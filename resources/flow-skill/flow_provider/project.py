"""
Creating and navigating Flow projects.

Flow moved from labs.google/fx/.../tools/flow to flow.google.com in 2026. The old
domain still redirects, but pointing straight at the new one saves a hop and a
timeout.
"""
from .browser import get_page

FLOW_BASE_URL = "https://flow.google.com"
FLOW_HOME_URL = f"{FLOW_BASE_URL}/?hl=es-419"

# flow-base-prompt-box is the prompt bar's custom element: once it is in the DOM,
# the project has finished rendering.
SEL_READY = "flow-base-prompt-box:visible"
SEL_NEW_PROJECT = (
    'button:has-text("Proyecto nuevo"), '
    'button:has-text("New project"), '
    'button:has-text("Project baru"), '
    'button:has-text("Proyek baru"), '
    'button[aria-label*="royecto nuevo"]'
)


def new_project_button(page):
    # Account language can override Chrome's locale; hidden variants must not win the first match.
    return page.locator(SEL_NEW_PROJECT).filter(visible=True).first


async def require_direct_composer(page) -> None:
    # Agent settings are defaults for autonomous actions, not a quote for one requested generation.
    if await page.locator("flow-creative-agent-prompt-box:visible").count():
        raise RuntimeError("FLOW_AGENT_MODE")


async def prepare_direct_composer(page) -> None:
    if await page.locator("flow-creative-agent-prompt-box:visible").count():
        close = page.locator('flow-agent-panel button[aria-label="Cerrar"]:visible')
        if await close.count():
            await close.first.click()
            await page.wait_for_timeout(1200)
        mode = page.locator('flow-agent-mode-toggle-chip button:visible')
        if await mode.count() and await mode.first.get_attribute("aria-pressed") == "true":
            await mode.first.click(force=True)
            # The control can animate across the page; verify its state instead of toggling twice.
            await page.locator('flow-agent-mode-toggle-chip button[aria-pressed="false"]:visible').first.wait_for(timeout=5000)
        if not await mode.count():
            raise RuntimeError("FLOW_AGENT_MODE")
        try:
            await page.locator("flow-creative-agent-prompt-box:visible").wait_for(state="hidden", timeout=5000)
        except Exception as error:
            raise RuntimeError("FLOW_AGENT_MODE") from error
        await require_direct_composer(page)


async def _dismiss_fullscreen_viewer(page) -> None:
    """Press Escape to close any viewer that opened by accident."""
    try:
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(800)
    except Exception:
        pass


async def ensure_all_media_tab(page) -> None:
    """Leave the left panel showing all media.

    Flow has shipped both list items and dashboard buttons for this navigation.
    """
    try:
        tab = page.locator('button:has-text("dashboard"):visible, mat-list-item:has-text("dashboard"):visible')
        if await tab.count() == 0:
            tab = page.locator('mat-list-item:has-text("Todos"):visible')
        if await tab.count() and await tab.first.is_visible():
            await tab.first.click()
            await page.wait_for_timeout(1200)
    except Exception:
        pass


async def create_project() -> tuple[str, str]:
    """Create a new project. Returns (project_id, project_url)."""
    page = await get_page()
    # Locale on the Chrome context alone does not override an Indonesian Google account.
    await page.goto(FLOW_HOME_URL, wait_until="domcontentloaded")
    await page.wait_for_timeout(4000)

    # Dismiss the what's-new banner or modal if one shows up.
    for sel in ['button[aria-label*="escartar banner"]', 'button[aria-label="Dismiss banner"]', 'button[aria-label="Tutup banner"]']:
        try:
            b = page.locator(sel)
            if await b.count() and await b.first.is_visible():
                await b.first.click()
                await page.wait_for_timeout(800)
        except Exception:
            pass

    btn = new_project_button(page)
    await btn.wait_for(state="visible", timeout=20000)
    await btn.click()

    await page.wait_for_url("**/project/**", timeout=20000)
    project_url = page.url
    project_id = project_url.rstrip("/").split("/")[-1].split("?")[0]

    # Without this wait the SPA has not painted the prompt bar yet.
    await page.wait_for_selector(SEL_READY, timeout=25000)
    await page.wait_for_timeout(2500)

    await _dismiss_fullscreen_viewer(page)
    await ensure_all_media_tab(page)
    return project_id, project_url


async def navigate_to_project(project_id: str) -> None:
    """Open an existing project."""
    page = await get_page()
    target = f"{FLOW_BASE_URL}/project/{project_id}?hl=es-419"
    if not page.url.startswith(target):
        await page.goto(target, wait_until="domcontentloaded")
        await page.wait_for_selector(SEL_READY, timeout=25000)
        await page.wait_for_timeout(3000)

    await _dismiss_fullscreen_viewer(page)
    await ensure_all_media_tab(page)
