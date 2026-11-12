"""Narrow JSON bridge for Bang Story; upstream logs never reach IPC or disk."""
import asyncio
import contextlib
import importlib.metadata
import json
import os
from pathlib import Path
import sys

# -I excludes the working directory and user site packages; only this reviewed tree is added.
sys.path.insert(0, str(Path(__file__).resolve().parent))


def result(**values):
    print(json.dumps(values), file=sys.__stdout__, flush=True)


def check_dependencies():
    expected = {"playwright": "1.61.0", "pyee": "13.0.1", "greenlet": "3.5.6", "typing_extensions": "4.16.0"}
    try:
        return sys.version_info >= (3, 10) and all(
            importlib.metadata.version(name) == version for name, version in expected.items()
        )
    except importlib.metadata.PackageNotFoundError:
        return False


def classify(error):
    text = str(error).lower()
    if "flow_project_unavailable" in text:
        return "project_unavailable"
    if "flow_agent_mode" in text:
        return "agent_mode"
    if "flow_upload_consent" in text:
        return "upload_consent"
    if "flow_setting_unavailable" in text:
        return "setting_unavailable"
    if "flow_unusual_activity" in text:
        return "unusual_activity"
    if "flow_price_over_limit" in text:
        return "price_limit"
    if "flow_price_unavailable" in text:
        return "price_unknown"
    if "singleton" in text or "processsingleton" in text or "user data directory is already in use" in text:
        return "profile_busy"
    if "executable doesn't exist" in text or "chrome" in text and "not found" in text:
        return "chrome_missing"
    if "usage limit" in text or "rate limit" in text:
        return "quota"
    if "timeout" in text or "timed out" in text:
        return "timeout"
    return "flow_changed"


STAGES = ("setup", "project", "composer", "submit", "wait", "download_api", "download_browser", "save")

# Upstream error text can carry signed media URLs or account details, so only these fixed codes (or the
# exception class name) leave the bridge. They are what tells a broken download from a broken generation.
REASONS = (
    ("could not find that result", "tile_missing"),
    ("options menu never appeared", "menu_missing"),
    ("no download option", "download_missing"),
    ("the download failed", "download_failed"),
    ("browser crashed", "browser_crash"),
    ("generation failed", "generation_error"),
    ("unexpected output", "unexpected_output"),
    ("unexpected flow media origin", "media_origin"),
    ("target closed", "browser_closed"),
    ("has been closed", "browser_closed"),
    ("timeout", "timeout"),
    ("timed out", "timeout"),
)


def reason(error):
    # The project and composer guards wrap the real failure; the wrapped one is the useful clue.
    error = error.__cause__ or error
    text = str(error).lower()
    for needle, code in REASONS:
        if needle in text:
            return code
    name = type(error).__name__
    return name if name.isidentifier() and len(name) <= 40 else "other"


def failure(request, error):
    values = {"ok": False, "error": classify(error)}
    flow = sys.modules.get("flow")
    progress = getattr(flow, "PROGRESS", None)
    if request.get("command") in ("video", "image") and isinstance(progress, dict) and progress.get("stage") in STAGES:
        values.update(stage=progress["stage"], reason=reason(error))
        if progress.get("api") == "fallback":
            values["api"] = "fallback"
    return values


async def run(request):
    import flow
    from flow_provider import api, browser, credits, settings
    from flow_provider.project import FLOW_HOME_URL, new_project_button, prepare_direct_composer

    command = request["command"]
    if command not in ("status", "login", "open", "video", "image"):
        raise ValueError("Unsupported command")
    profile = Path(settings.FLOW_CHROME_PROFILE)
    if command not in ("login", "open") and not (profile / "Default").is_dir():
        result(ok=False, error="signed_out")
        return
    if command in ("video", "image"):
        output = Path(request["out"]).resolve()
        limit = int(request["maxCredits"])
        if not 1 <= limit <= 1000 or request["aspect"] not in ("16:9", "9:16"):
            raise ValueError("Unsupported settings")
        os.environ["BANG_STORY_FLOW_MAX_CREDITS"] = str(limit)
    if command == "image":
        if output.suffix != ".png" or request["model"] not in flow.SEL_MODEL_IMG:
            raise ValueError("Unsupported settings")
        refs = request.get("refs", [])
        if not isinstance(refs, list) or len(refs) > 3:
            raise ValueError("Unsupported references")
        refs = [str(Path(ref).resolve(strict=True)) for ref in refs]
        if any(not Path(ref).is_file() or Path(ref).suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp") for ref in refs):
            raise ValueError("Unsupported image")
    if command == "video":
        image = Path(request["image"]).resolve(strict=True)
        if not image.is_file() or image.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            raise ValueError("Unsupported image")
        output = Path(request["out"]).resolve()
        if output.suffix != ".mp4":
            raise ValueError("Unsupported output")
        if request["model"] not in flow.SEL_MODEL_VID or request["aspect"] not in ("16:9", "9:16"):
            raise ValueError("Unsupported settings")
        limit = int(request["maxCredits"])
        if not 1 <= limit <= 1000:
            raise ValueError("Unsupported credit limit")
        os.environ["BANG_STORY_FLOW_MAX_CREDITS"] = str(limit)

    profile.parent.mkdir(parents=True, exist_ok=True)
    flow.PROGRESS.update(stage="setup", api=None)
    await browser.startup()
    try:
        page = await browser.get_page()
        if command in ("login", "open"):
            await page.goto(FLOW_HOME_URL, wait_until="domcontentloaded")
            if command == "login":
                await new_project_button(page).wait_for(state="visible", timeout=300_000)
                if not page.url.startswith("https://flow.google.com/"):
                    raise RuntimeError("Not signed in")
                result(ok=True)
            else:
                while not page.is_closed():
                    await asyncio.sleep(1)
            return
        if command == "status":
            await page.goto(FLOW_HOME_URL, wait_until="domcontentloaded")
            await page.wait_for_timeout(5000)
            if not page.url.startswith("https://flow.google.com/"):
                result(ok=False, error="signed_out")
                return
            balance = await credits.read_credits()
            if balance is None:
                result(ok=False, error="credits_unknown")
                return
            result(ok=True, credits=balance)
            return

        output.parent.mkdir(parents=True, exist_ok=True)
        flow._reached("project")
        try:
            await flow._open_project()
        except Exception as error:
            # Project navigation precedes uploads, prompt entry and the only generation click.
            raise RuntimeError("FLOW_PROJECT_UNAVAILABLE") from error
        flow._reached("composer")
        try:
            await prepare_direct_composer(page)
        except Exception as error:
            # Nothing has been sent yet, so this must not read as a generation that may have cost credits.
            raise RuntimeError("FLOW_AGENT_MODE") from error
        if command == "image":
            files = await flow._gen_image(request["prompt"], request["aspect"], request["model"], 1, refs, str(output))
        else:
            files = await flow._gen_video(
                request["prompt"], request["aspect"], request["model"], 1,
                str(image), None, [], str(output), duration=request["duration"],
                gen_res=request["resolution"], resolution="720p",
            )
        flow._reached("save")
        if len(files) != 1 or Path(files[0]).resolve() != output or not output.is_file():
            raise RuntimeError("Unexpected output")
        result(ok=True)
    finally:
        await browser.shutdown()
        api._memory_session = None


def main():
    if not check_dependencies():
        result(ok=False, error="dependencies")
        return 1
    request = json.loads(sys.stdin.read())
    if request.get("command") == "doctor":
        result(ok=True)
        return 0
    try:
        # Original diagnostics can contain signed media URLs and browser account details.
        with open(os.devnull, "w") as sink, contextlib.redirect_stdout(sink), contextlib.redirect_stderr(sink):
            asyncio.run(run(request))
        return 0
    except Exception as error:
        result(**failure(request, error))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
