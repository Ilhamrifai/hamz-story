"""
Typing and submitting the prompt in Google Flow.

New UI (mapped 2026-09-16): the editor is a ProseMirror instance inside
flow-rich-text-editor, and the submit button is found by its aria-label
("Iniciar generacion"), not by an icon name.
"""
import re

from .browser import close_overlays, get_page
from .configure import read_planned_cost
from .project import require_direct_composer

SEL_PROMPT_BOX = "flow-base-prompt-box:visible"
SEL_PROMPT = f'{SEL_PROMPT_BOX} div[contenteditable="true"]:visible'
SEL_SUBMIT = f'{SEL_PROMPT_BOX} button[aria-label*="niciar generaci"]:visible'


def one_line(prompt: str) -> str:
    """Typing a newline presses Enter, which sends the prompt; a Tab would leave the box.

    An 8-line prompt became 8 paid generations of its fragments, and the first of
    them to finish, knowing nothing of the later lines, was saved as the result.
    """
    return re.sub(r"\s*[\r\n\t\f\v]+\s*", " ", prompt).strip()


async def submit_prompt(prompt: str, typing_delay_ms: int = 5) -> None:
    """Type the prompt and submit it.

    The typing delay is deliberately low: at 30ms an 800-character prompt spent
    24 seconds just being typed out.
    """
    page = await get_page()
    await require_direct_composer(page)
    await close_overlays(page)

    box = page.locator(SEL_PROMPT)
    if await box.count() == 0:
        raise RuntimeError("Could not find Flow's prompt box.")
    await box.first.click(force=True)
    await page.keyboard.press("Control+a")
    await page.keyboard.type(one_line(prompt), delay=typing_delay_ms)
    await page.wait_for_timeout(500)

    # Flow can refresh the quote after typing; check again immediately before the only click.
    submit = page.locator(SEL_SUBMIT)
    await submit.first.wait_for(state="visible", timeout=6000)
    import os
    quote = await read_planned_cost(page)
    if quote is None or quote < 0:
        raise RuntimeError("FLOW_PRICE_UNAVAILABLE")
    if quote > int(os.environ.get("BANG_STORY_FLOW_MAX_CREDITS", "20")):
        raise RuntimeError("FLOW_PRICE_OVER_LIMIT")
    # A click timeout can happen after submission; never risk a second charge.
    await submit.first.click(force=True)
