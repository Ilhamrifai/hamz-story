"""Security regression checks for the bundled Flow adapter; no browser or network."""
import asyncio
import hashlib
import importlib.util
import inspect
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

ROOT = Path(__file__).resolve().parents[1] / "resources" / "flow-skill"
TEMP = tempfile.TemporaryDirectory()
os.environ["BANG_STORY_FLOW_HOME"] = TEMP.name
os.environ["BANG_STORY_FLOW_MAX_CREDITS"] = "20"
# Bytecode written into the bundle reads as unaudited code to the app's bundle check, which then refuses to run Flow.
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT))
import flow
from flow_provider import api, browser, canvas, configure, credits, project, prompt, settings, wait

BRIDGE_SPEC = importlib.util.spec_from_file_location("flow_bridge", ROOT / "bridge.py")
bridge = importlib.util.module_from_spec(BRIDGE_SPEC)
BRIDGE_SPEC.loader.exec_module(bridge)


class SecurityChecks(unittest.TestCase):
    def test_frame_upload_uses_the_chosen_file_and_returns_its_new_asset(self):
        async def check():
            page, upload, add, chooser, event = (MagicMock() for _ in range(5))
            upload.count = AsyncMock(return_value=1)
            upload.first.click = AsyncMock()
            add.first.wait_for = AsyncMock(side_effect=TimeoutError())
            chooser.set_files = AsyncMock()
            event.value = asyncio.get_running_loop().create_future()
            event.value.set_result(chooser)
            page.expect_file_chooser.return_value.__aenter__.return_value = event
            page.locator.side_effect = [MagicMock(filter=MagicMock(return_value=upload)), MagicMock(filter=MagicMock(return_value=add))]
            page.wait_for_timeout = AsyncMock()
            page.keyboard.press = AsyncMock()
            with patch.object(canvas, "get_page", new=AsyncMock(return_value=page)), patch.object(canvas, "_open_add_menu", new=AsyncMock()), patch.object(canvas, "snapshot_assets", new=AsyncMock(side_effect=[[{"id": "old"}], [{"id": "old"}, {"id": "uploaded"}]])):
                self.assertEqual(await canvas.upload_media("chosen image.png"), "uploaded")
                chooser.set_files.assert_awaited_once_with("chosen image.png")
                upload.first.click.assert_awaited_once()
        asyncio.run(check())

    def test_upload_consent_is_reported_and_never_accepted(self):
        async def check():
            page, upload, add, chooser, event, dialog = (MagicMock() for _ in range(6))
            upload.count = AsyncMock(return_value=1)
            upload.first.click = AsyncMock()
            add.first.wait_for = AsyncMock(side_effect=TimeoutError())
            add.first.click = AsyncMock()
            chooser.set_files = AsyncMock()
            event.value = asyncio.get_running_loop().create_future()
            event.value.set_result(chooser)
            page.expect_file_chooser.return_value.__aenter__.return_value = event
            dialog.count = AsyncMock(return_value=1)
            dialog.first.click = AsyncMock()
            page.locator.side_effect = [MagicMock(filter=MagicMock(return_value=upload)), MagicMock(filter=MagicMock(return_value=add)), dialog]
            page.wait_for_timeout = AsyncMock()
            page.keyboard.press = AsyncMock()
            with patch.object(canvas, "get_page", new=AsyncMock(return_value=page)), patch.object(canvas, "_open_add_menu", new=AsyncMock()), patch.object(canvas, "snapshot_assets", new=AsyncMock(return_value=[])):
                with self.assertRaisesRegex(RuntimeError, "FLOW_UPLOAD_CONSENT") as caught:
                    await canvas.upload_media("chosen image.png")
            self.assertEqual(bridge.classify(caught.exception), "upload_consent")
            dialog.first.click.assert_not_called()
            add.first.click.assert_not_called()
        asyncio.run(check())

    def test_credit_reading_closes_the_account_panel_with_its_own_button(self):
        page, chip, close = MagicMock(), MagicMock(), MagicMock()
        chip.count = AsyncMock(return_value=1)
        chip.first.click = AsyncMock()
        close.count = AsyncMock(return_value=1)
        close.first.click = AsyncMock()
        page.locator.side_effect = lambda selector: close if selector == credits.SEL_ACCOUNT_CLOSE else chip
        page.wait_for_timeout = AsyncMock()
        page.evaluate = AsyncMock(return_value=["838 créditos de Google Flow"])
        with patch.object(credits, "get_page", new=AsyncMock(return_value=page)), patch.object(credits, "close_overlays", new=AsyncMock()):
            self.assertEqual(asyncio.run(credits.read_credits()), 838)
        close.first.click.assert_awaited_once()

    def test_a_stuck_composer_reads_as_not_sent(self):
        profile = Path(TEMP.name) / "test-stuck-chrome"
        (profile / "Default").mkdir(parents=True, exist_ok=True)
        image = Path(TEMP.name) / "stuck-input.png"
        image.write_bytes(b"image")
        request = dict(command="video", image=str(image), out=str(Path(TEMP.name) / "stuck.mp4"), prompt="p", model="Veo 3.1 - Lite",
                       aspect="16:9", maxCredits=20, duration=8, resolution="720p")
        page = MagicMock()
        stuck = MagicMock()
        stuck.count = AsyncMock(return_value=1)
        stuck.first.click = AsyncMock(side_effect=TimeoutError("Timeout 30000ms exceeded"))
        page.locator.return_value = stuck
        with patch.object(settings, "FLOW_CHROME_PROFILE", str(profile)), patch.object(browser, "startup", new=AsyncMock()), patch.object(browser, "shutdown", new=AsyncMock()), patch.object(browser, "get_page", new=AsyncMock(return_value=page)), patch.object(flow, "_open_project", new=AsyncMock()), patch.object(flow, "_gen_video", new=AsyncMock()) as generate:
            with self.assertRaisesRegex(RuntimeError, "FLOW_AGENT_MODE") as caught:
                asyncio.run(bridge.run(request))
            self.assertEqual(bridge.classify(caught.exception), "agent_mode")
            generate.assert_not_called()

    def test_project_navigation_pins_language_and_ignores_hidden_buttons(self):
        page = MagicMock()
        page.goto = AsyncMock()
        page.wait_for_timeout = AsyncMock()
        page.wait_for_url = AsyncMock()
        page.wait_for_selector = AsyncMock()
        page.url = "https://flow.google.com/project/example?hl=es-419"
        page.locator.return_value.count = AsyncMock(return_value=0)
        button = page.locator.return_value.filter.return_value.first
        button.wait_for = AsyncMock()
        button.click = AsyncMock()
        with patch.object(project, "get_page", new=AsyncMock(return_value=page)), patch.object(project, "_dismiss_fullscreen_viewer", new=AsyncMock()), patch.object(project, "ensure_all_media_tab", new=AsyncMock()):
            self.assertEqual(asyncio.run(project.create_project())[0], "example")
            page.goto.assert_awaited_once_with(project.FLOW_HOME_URL, wait_until="domcontentloaded")
            page.locator.return_value.filter.assert_called_once_with(visible=True)
            button.click.assert_awaited_once()
            page.url = "https://flow.google.com/"
            asyncio.run(project.navigate_to_project("example"))
            self.assertEqual(page.goto.call_args.args[0], "https://flow.google.com/project/example?hl=es-419")
        self.assertIn('Project baru', project.SEL_NEW_PROJECT)
        self.assertIn('Proyek baru', project.SEL_NEW_PROJECT)

    def test_failed_project_navigation_never_starts_generation(self):
        profile = Path(TEMP.name) / "test-chrome"
        (profile / "Default").mkdir(parents=True, exist_ok=True)
        image = Path(TEMP.name) / "input.png"
        image.write_bytes(b"image")
        request = dict(command="video", image=str(image), out=str(Path(TEMP.name) / "out.mp4"),
                       prompt="p", model="Veo 3.1 - Lite", aspect="16:9", maxCredits=20,
                       duration=8, resolution="720p")
        with patch.object(settings, "FLOW_CHROME_PROFILE", str(profile)), patch.object(browser, "startup", new=AsyncMock()), patch.object(browser, "shutdown", new=AsyncMock()) as shutdown, patch.object(browser, "get_page", new=AsyncMock()), patch.object(flow, "_open_project", new=AsyncMock(side_effect=TimeoutError("timed out"))), patch.object(flow, "_gen_video", new=AsyncMock()) as generate:
            with self.assertRaisesRegex(RuntimeError, "FLOW_PROJECT_UNAVAILABLE") as caught:
                asyncio.run(bridge.run(request))
            self.assertEqual(bridge.classify(caught.exception), "project_unavailable")
            generate.assert_not_called()
            shutdown.assert_awaited_once()

    def test_agent_composer_never_uploads_or_starts_generation(self):
        profile = Path(TEMP.name) / "test-agent-chrome"
        (profile / "Default").mkdir(parents=True, exist_ok=True)
        image = Path(TEMP.name) / "agent-input.png"
        image.write_bytes(b"image")
        page = MagicMock()
        agent, missing = MagicMock(), MagicMock()
        agent.count = AsyncMock(return_value=1)
        missing.count = AsyncMock(return_value=0)
        page.locator.side_effect = lambda selector: agent if selector == "flow-creative-agent-prompt-box:visible" else missing
        for command, model, suffix in (("video", "Veo 3.1 - Lite", ".mp4"), ("image", "Nano Banana 2", ".png")):
            request = dict(command=command, image=str(image), out=str(Path(TEMP.name) / ("agent-output" + suffix)),
                           prompt="p", model=model, aspect="16:9", maxCredits=20, duration=8, resolution="720p")
            with patch.object(settings, "FLOW_CHROME_PROFILE", str(profile)), patch.object(browser, "startup", new=AsyncMock()), patch.object(browser, "shutdown", new=AsyncMock()) as shutdown, patch.object(browser, "get_page", new=AsyncMock(return_value=page)), patch.object(flow, "_open_project", new=AsyncMock()), patch.object(flow, "_gen_video", new=AsyncMock()) as video, patch.object(flow, "_gen_image", new=AsyncMock()) as picture:
                with self.assertRaisesRegex(RuntimeError, "FLOW_AGENT_MODE") as caught:
                    asyncio.run(bridge.run(request))
                self.assertEqual(bridge.classify(caught.exception), "agent_mode")
                video.assert_not_called()
                picture.assert_not_called()
                shutdown.assert_awaited_once()

    def test_failed_download_reports_its_stage_without_upstream_text(self):
        image = Path(TEMP.name) / "download-frame.png"
        image.write_bytes(b"image")
        fake = types.SimpleNamespace(
            select_video_mode=AsyncMock(return_value=10), upload_media=AsyncMock(return_value="uploaded-image"),
            upload_frame=AsyncMock(), snapshot_assets=AsyncMock(return_value=[]), seen_asset_ids=lambda: [],
            get_page=AsyncMock(), read_planned_cost=AsyncMock(return_value=10), submit_prompt=AsyncMock(),
            wait_for_new_assets=AsyncMock(return_value=[{"id": "video"}]),
        )
        leak = RuntimeError("The result's options menu never appeared on hover. https://flow-content.google/video/signed?token=secret me@example.com")
        flow.PROGRESS.update(stage="setup", api=None)
        with patch.object(flow, "flow", fake), patch.object(flow, "_download_via_api", new=AsyncMock(return_value=None)), patch.object(flow, "_download_via_browser", new=AsyncMock(side_effect=leak)):
            with self.assertRaises(RuntimeError) as caught:
                asyncio.run(flow._gen_video("p", "16:9", "Veo 3.1 - Lite", 1, str(image), None, [], "out.mp4", duration=8, gen_res="720p"))
        report = bridge.failure({"command": "video"}, caught.exception)
        self.assertEqual(report, {"ok": False, "error": "flow_changed", "stage": "download_browser", "reason": "menu_missing", "api": "fallback"})
        self.assertNotIn("secret", json.dumps(report))
        fake.submit_prompt.assert_awaited_once()
        # An unknown error leaves only its class name, never its text.
        self.assertEqual(bridge.reason(ValueError("https://flow-content.google/x me@example.com")), "ValueError")
        # A wrapped guard error reports the cause it wrapped.
        try:
            try:
                raise TimeoutError("Timeout 30000ms exceeded")
            except TimeoutError as cause:
                raise RuntimeError("FLOW_PROJECT_UNAVAILABLE") from cause
        except RuntimeError as wrapped:
            self.assertEqual(bridge.reason(wrapped), "timeout")
        self.assertNotIn("stage", bridge.failure({"command": "status"}, RuntimeError("x")))

    def test_runtime_matches_reviewed_manifest(self):
        files = json.loads((ROOT / "manifest.json").read_text())["files"]
        for name, expected in files.items():
            self.assertEqual(hashlib.sha256((ROOT / name).read_bytes()).hexdigest(), expected, name)

    def test_model_prefix_never_selects_a_different_model(self):
        page = MagicMock()
        page.wait_for_timeout = AsyncMock()
        button, items, item = MagicMock(), MagicMock(), MagicMock()
        button.count = AsyncMock(return_value=1)
        button.first.click = AsyncMock()
        items.count = AsyncMock(return_value=1)
        items.nth.return_value = item
        item.click = AsyncMock()
        page.locator.side_effect = [button, items]
        item.inner_text = AsyncMock(return_value="🍌 Nano Banana 2 Lite")
        with self.assertRaisesRegex(RuntimeError, "not in Flow's menu"):
            asyncio.run(configure._select_model(page, "Nano Banana 2"))
        item.click.assert_not_called()
        page.locator.side_effect = [button, items]
        item.inner_text = AsyncMock(return_value="🍌 Nano Banana 2.1")
        asyncio.run(configure._select_model(page, "Nano Banana 2.1"))
        item.click.assert_awaited_once()

    def test_fixed_video_settings_must_match_the_requested_value(self):
        for label, option, wanted in (("duration", ("8 s", "8 s"), "8 s"),
                                      ("resolution", ("720p", "720p"), "720p")):
            page = MagicMock()
            radio, summary = MagicMock(), MagicMock()
            radio.count = AsyncMock(return_value=0)
            page.locator.side_effect = [radio, summary]
            summary.first.inner_text = AsyncMock(return_value="Video · 720p · 8\u00a0s")
            asyncio.run(configure._select_video_setting(page, option, wanted, label))
            page.locator.side_effect = [radio, summary]
            summary.first.inner_text = AsyncMock(return_value="Video · 360p · 4 s")
            with self.assertRaisesRegex(RuntimeError, "FLOW_SETTING_UNAVAILABLE"):
                asyncio.run(configure._select_video_setting(page, option, wanted, label))

    def test_session_is_memory_only(self):
        api.save_session("SECRET", [{"name": "SID", "value": "SECRET", "domain": ".google.com"}])
        self.assertEqual(api.load_session()["at"], "SECRET")
        self.assertFalse((Path(TEMP.name).parent / "api_session.json").exists())
        self.assertEqual(list(Path(TEMP.name).rglob("*.json")), [])

    def test_media_rejects_other_origins(self):
        urls = ["http://flow-content.google/video/x", "https://flow-content.google.evil/video/x",
                "https://evil.example/video/x", "https://flow-content.google:8080/video/x",
                "https://user:password@flow-content.google/video/x", "file:///C:/Windows/win.ini"]
        for url in urls:
            with patch.object(api, "asset_info", return_value={"url": url}), patch.object(api, "_open") as opened:
                with self.assertRaises(RuntimeError):
                    api.download("id", str(Path(TEMP.name) / "out.mp4"), {"cookies": []})
                opened.assert_not_called()

    def test_signed_media_request_does_not_contain_google_cookie(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b""
        with patch.object(api, "asset_info", return_value={"url": "https://flow-content.google/video/x"}), patch.object(api, "_open", return_value=response) as opened:
            api.download("id", str(Path(TEMP.name) / "out.mp4"), {"cookies": [{"name": "SID", "value": "SECRET", "domain": ".google.com"}]})
            headers = dict(opened.call_args.args[0].header_items())
            self.assertNotIn("Cookie", headers)
            self.assertNotIn("SECRET", str(headers))

    def test_authenticated_redirect_is_refused(self):
        with self.assertRaises(RuntimeError):
            api._NoRedirect().redirect_request(None, None, 302, "", {}, "https://evil.example")

    def test_browser_security_and_recording(self):
        self.assertFalse(settings.FLOW_RECORD_DIR)
        self.assertFalse(settings.FLOW_SESSION_FILE)
        self.assertNotIn("--no-sandbox", browser._CHROME_ARGS)
        self.assertNotIn("--safebrowsing-disable-download-protection", browser._CHROME_ARGS)
        self.assertEqual(inspect.signature(wait.wait_for_new_assets).parameters["max_retries"].default, 0)

    def test_unknown_or_excessive_quote_never_submits(self):
        for quote in (None, 21, -1):
            fake = types.SimpleNamespace(select_video_mode=AsyncMock(return_value=quote), submit_prompt=AsyncMock())
            with patch.object(flow, "flow", fake):
                with self.assertRaisesRegex(RuntimeError, "FLOW_PRICE"):
                    asyncio.run(flow._gen_video("p", "16:9", "Veo 3.1 - Fast", 1, None, None, [], "out.mp4"))
                fake.submit_prompt.assert_not_called()

    def test_image_unknown_or_excessive_quote_never_submits(self):
        for quote in (None, 21, -1):
            fake = types.SimpleNamespace(
                select_image_mode=AsyncMock(), snapshot_assets=AsyncMock(return_value=[]),
                seen_asset_ids=lambda: [], get_page=AsyncMock(),
                read_planned_cost=AsyncMock(return_value=quote), submit_prompt=AsyncMock(),
            )
            with patch.object(flow, "flow", fake):
                with self.assertRaisesRegex(RuntimeError, "FLOW_PRICE"):
                    asyncio.run(flow._gen_image("p", "9:16", "Nano Banana 2", 1, [], "out.png"))
                fake.submit_prompt.assert_not_called()

    def test_image_zero_quote_and_references_submit_once(self):
        fake = types.SimpleNamespace(
            select_image_mode=AsyncMock(), snapshot_assets=AsyncMock(return_value=[]),
            seen_asset_ids=lambda: [], get_page=AsyncMock(),
            read_planned_cost=AsyncMock(return_value=0), submit_prompt=AsyncMock(),
            wait_for_new_assets=AsyncMock(return_value=[{"id": "image"}]),
        )
        with patch.object(flow, "flow", fake), patch.object(flow, "_attach_refs", new=AsyncMock()) as attach, patch.object(flow, "_download_via_api", new=AsyncMock(return_value=["out.png"])):
            self.assertEqual(asyncio.run(flow._gen_image("p", "9:16", "Nano Banana 2", 1, ["sheet.png"], "out.png")), ["out.png"])
            attach.assert_awaited_once_with(["sheet.png"])
            fake.submit_prompt.assert_awaited_once_with("p")
            self.assertFalse(fake.wait_for_new_assets.call_args.kwargs["is_video"])

    def test_quote_parser_never_underreads_thousands_or_decimals(self):
        for text, expected in [("0 créditos", 0), ("20 credits", 20), ("1,000 créditos", 1000), ("1.200 créditos", 1200), ("1\u202f000 créditos", 1000), ("1,5 créditos", None), ("-1 credits", None), ("unknown", None)]:
            page = MagicMock()
            label = page.locator.return_value
            label.count = AsyncMock(return_value=1)
            label.first.inner_text = AsyncMock(return_value=text)
            self.assertEqual(asyncio.run(configure.read_planned_cost(page)), expected, text)

    def test_closed_settings_quote_is_reopened_and_ambiguous_quotes_are_refused(self):
        page = MagicMock()
        label = page.locator.return_value
        label.count = AsyncMock(side_effect=[0, 1])
        label.first.inner_text = AsyncMock(return_value="10 credits")
        with patch.object(configure, "_open_panel", new=AsyncMock()) as opened, patch.object(configure, "_close_panel", new=AsyncMock()) as closed:
            self.assertEqual(asyncio.run(configure.read_planned_cost(page)), 10)
            opened.assert_awaited_once_with(page)
            closed.assert_awaited_once_with(page)
        label.count = AsyncMock(return_value=2)
        label.first.inner_text.reset_mock()
        self.assertIsNone(asyncio.run(configure.read_planned_cost(page)))
        label.first.inner_text.assert_not_called()

    def test_quote_is_checked_again_after_frame_attachment(self):
        fake = types.SimpleNamespace(
            select_video_mode=AsyncMock(return_value=10), upload_frame=AsyncMock(),
            snapshot_assets=AsyncMock(return_value=[]), seen_asset_ids=lambda: [],
            get_page=AsyncMock(), read_planned_cost=AsyncMock(return_value=21), submit_prompt=AsyncMock(),
        )
        with patch.object(flow, "flow", fake):
            with self.assertRaisesRegex(RuntimeError, "FLOW_PRICE_OVER_LIMIT"):
                asyncio.run(flow._gen_video("p", "16:9", "Veo 3.1 - Fast", 1, "asset-id", None, [], "out.mp4"))
            fake.upload_frame.assert_awaited_once()
            fake.submit_prompt.assert_not_called()

    def test_success_uses_requested_frame_and_one_submission(self):
        image = Path(TEMP.name) / "first frame.png"
        image.write_bytes(b"image")
        fake = types.SimpleNamespace(
            select_video_mode=AsyncMock(return_value=10), upload_media=AsyncMock(return_value="uploaded-image"),
            upload_frame=AsyncMock(), snapshot_assets=AsyncMock(return_value=[]), seen_asset_ids=lambda: [],
            get_page=AsyncMock(), read_planned_cost=AsyncMock(return_value=10), submit_prompt=AsyncMock(),
            wait_for_new_assets=AsyncMock(return_value=[{"id": "video"}]),
        )
        with patch.object(flow, "flow", fake), patch.object(flow, "_download_via_api", new=AsyncMock(return_value=["out.mp4"])):
            result = asyncio.run(flow._gen_video("my prompt", "16:9", "Veo 3.1 - Lite", 1, str(image), None, [], "out.mp4", duration=8, gen_res="720p"))
            self.assertEqual(result, ["out.mp4"])
            fake.upload_frame.assert_awaited_once_with("uploaded-image", "start")
            fake.submit_prompt.assert_awaited_once_with("my prompt")
            self.assertEqual(fake.select_video_mode.call_args.kwargs["duration"], 8)

    def test_uncertain_submit_click_is_not_retried(self):
        page = MagicMock()
        page.keyboard.press = AsyncMock()
        page.keyboard.type = AsyncMock()
        page.wait_for_timeout = AsyncMock()
        box = MagicMock()
        box.count = AsyncMock(return_value=1)
        box.first.click = AsyncMock()
        button = MagicMock()
        button.first.wait_for = AsyncMock()
        button.first.click = AsyncMock(side_effect=TimeoutError("uncertain"))
        page.locator.side_effect = [box, button]
        with patch.object(prompt, "get_page", new=AsyncMock(return_value=page)), patch.object(prompt, "require_direct_composer", new=AsyncMock()), patch.object(prompt, "close_overlays", new=AsyncMock()), patch.object(prompt, "read_planned_cost", new=AsyncMock(return_value=10)):
            with self.assertRaises(TimeoutError):
                asyncio.run(prompt.submit_prompt("p"))
            button.first.click.assert_awaited_once()

    def test_multi_line_prompt_is_typed_without_newlines(self):
        # A typed newline presses Enter and sends the prompt, so one clip would pay for one generation per line.
        typed = prompt.one_line("STYLE: a\nAUDIO: b\r\n\n  NO: c\t(0-2 s) d\n")
        self.assertEqual(typed, "STYLE: a AUDIO: b NO: c (0-2 s) d")
        self.assertEqual(prompt.one_line("one line stays  as it is"), "one line stays  as it is")
        page = MagicMock()
        page.keyboard.press = AsyncMock()
        page.keyboard.type = AsyncMock()
        page.wait_for_timeout = AsyncMock()
        box, button = MagicMock(), MagicMock()
        box.count = AsyncMock(return_value=1)
        box.first.click = AsyncMock()
        button.first.wait_for = AsyncMock()
        button.first.click = AsyncMock()
        page.locator.side_effect = [box, button]
        with patch.object(prompt, "get_page", new=AsyncMock(return_value=page)), patch.object(prompt, "require_direct_composer", new=AsyncMock()), patch.object(prompt, "close_overlays", new=AsyncMock()), patch.object(prompt, "read_planned_cost", new=AsyncMock(return_value=10)):
            asyncio.run(prompt.submit_prompt("line one\nline two"))
        page.keyboard.type.assert_awaited_once_with("line one line two", delay=5)
        button.first.click.assert_awaited_once()

    def test_unusual_activity_card_stops_the_wait_at_once(self):
        page = MagicMock()
        page.wait_for_timeout = AsyncMock()
        page.evaluate = AsyncMock(return_value=[])
        unusual = iter([0, 1])
        def locate(selector):
            found = MagicMock()
            if selector == wait.SEL_UNUSUAL_TEXT:
                found.count = AsyncMock(side_effect=lambda: next(unusual))
            else:
                found.count = AsyncMock(return_value=0)
            return found
        page.locator.side_effect = locate
        with patch.object(wait, "get_page", new=AsyncMock(return_value=page)):
            with self.assertRaisesRegex(RuntimeError, "FLOW_UNUSUAL_ACTIVITY"):
                asyncio.run(wait.wait_for_new_assets([], expected=1, is_video=True))
        self.assertEqual(bridge.classify(RuntimeError("FLOW_UNUSUAL_ACTIVITY")), "unusual_activity")

    def test_price_change_after_typing_prevents_submit(self):
        page = MagicMock()
        page.keyboard.press = AsyncMock()
        page.keyboard.type = AsyncMock()
        page.wait_for_timeout = AsyncMock()
        box, button = MagicMock(), MagicMock()
        box.count = AsyncMock(return_value=1)
        box.first.click = AsyncMock()
        button.first.wait_for = AsyncMock()
        button.first.click = AsyncMock()
        page.locator.side_effect = [box, button]
        for quote in (None, 1000):
            page.locator.side_effect = [box, button]
            with patch.object(prompt, "get_page", new=AsyncMock(return_value=page)), patch.object(prompt, "require_direct_composer", new=AsyncMock()), patch.object(prompt, "close_overlays", new=AsyncMock()), patch.object(prompt, "read_planned_cost", new=AsyncMock(return_value=quote)):
                with self.assertRaisesRegex(RuntimeError, "FLOW_PRICE"):
                    asyncio.run(prompt.submit_prompt("p"))
                button.first.click.assert_not_called()


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        TEMP.cleanup()
