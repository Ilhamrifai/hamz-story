"""
Uploading local files and reusing project assets as references.

New UI (mapped 2026-09-16): references no longer come from a modal with a search
box. There is a single menu on the prompt bar:

    button[aria-label*="ingredientes al cuadro"]
      mat-list-item: all | images | videos | voices | characters | avatars | uploads
      button "upload Cargar contenido multimedia"

To reuse an asset that is ALREADY in the project you do not need this at all:
download.add_asset_to_prompt(asset_id) does it from the result's own menu.
"""
from pathlib import Path

from .browser import close_overlays, get_page
from .registry import capture_name
from .wait import snapshot_assets

SEL_ADD_MENU = 'flow-base-prompt-box:visible button[aria-label*="ingredientes al cuadro"]:visible'
SEL_PROJECT_ADD_MENU = 'button[aria-label="Agregar menú de contenido multimedia"]:visible'
SEL_UPLOAD = (
    'button:has-text("Cargar contenido multimedia"), '
    'button:has-text("Upload media"), '
    'button:has-text("upload")'
)
SEL_ADD_TO_PROMPT = (
    '[role="menuitem"]:has-text("Agregar a la instrucci"), '
    'button:has-text("Agregar a la instrucci"), '
    'button:has-text("Add to prompt")'
)
# Flow's first upload on a profile asks its owner to confirm the rights to the image. Only a real dialog can appear here,
# since the add menu has no dialog role, and matching the role also works when the account overrides the page language.
SEL_BLOCKING_DIALOG = '[role="dialog"]:visible, [role="alertdialog"]:visible'


async def _open_add_menu(page) -> None:
    await close_overlays(page)
    btn = page.locator(SEL_ADD_MENU)
    if await btn.count() == 0:
        # Frames mode replaces the composer's add button with first/last slots.
        # Upload to the project first; upload_frame then selects that exact asset.
        btn = page.locator(SEL_PROJECT_ADD_MENU)
    if await btn.count() == 0:
        raise RuntimeError(
            "Could not find Flow's ingredients or project-upload menu."
        )
    await btn.first.click()
    await page.wait_for_timeout(1800)


async def upload_media(file_path: str) -> str:
    """Upload a local file and attach it to the prompt.

    Returns the id of the uploaded asset. If the file does not end up attached
    to the prompt the generation would silently ignore it, so this verifies the
    asset actually shows up.
    """
    page = await get_page()
    before = {a["id"] for a in await snapshot_assets()}

    await _open_add_menu(page)

    upload = page.locator(SEL_UPLOAD).filter(visible=True)
    if await upload.count() == 0:
        await page.keyboard.press("Escape")
        raise RuntimeError("The ingredients menu offers no upload option.")

    # Hidden composers retain file inputs; use the chooser of the visible menu.
    async with page.expect_file_chooser(timeout=15_000) as fc:
        await upload.first.click(force=True)
    chooser = await fc.value
    await chooser.set_files(str(file_path))

    # Confirm, if Flow asks for the extra attach step.
    add = page.locator(SEL_ADD_TO_PROMPT).filter(visible=True)
    try:
        await add.first.wait_for(state="visible", timeout=8000)
        await add.first.click()
        await page.wait_for_timeout(1200)
    except Exception:
        pass  # in the new UI an upload usually attaches itself

    # Wait until the asset exists in the project.
    for _ in range(30):
        await page.wait_for_timeout(2000)
        fresh = [a for a in await snapshot_assets() if a["id"] not in before]
        if fresh:
            await page.keyboard.press("Escape")
            await page.wait_for_timeout(500)
            return fresh[0]["id"]
        # That confirmation is the user's own statement about their image, so it is reported and never clicked here.
        if await page.locator(SEL_BLOCKING_DIALOG).count():
            raise RuntimeError("FLOW_UPLOAD_CONSENT")

    await page.keyboard.press("Escape")
    raise RuntimeError(f"Uploaded '{file_path}' but it never appeared as a project asset.")


# Historical name: flow.py and the older docs call it this.
upload_standalone_image = upload_media


SEL_FRAME_BAR = "flow-ingredient-bar:visible"
# The slots are labelled "Iniciar" and "Finalizar". The original code looked for
# "Fin", which is why it never found them.
SEL_SLOT_START = f'{SEL_FRAME_BAR} button:has-text("Iniciar"):visible'
SEL_SLOT_END = f'{SEL_FRAME_BAR} button:has-text("Finalizar"):visible'
# Dialog title: "Seleccionar una imagen de marco".
SEL_FRAME_DIALOG = '[role="dialog"]:visible'


async def upload_frame(file_path_or_id: str, slot: str = "start") -> str:
    """Put an image into the first or last frame slot. Returns its asset id.

    The slot opens a "pick a frame image" dialog that only lists assets already
    in this Flow project -- it cannot take a local file directly. So a local
    path is uploaded first and then picked from the dialog.

    Needs the panel in frames sub-mode: that is what puts flow-ingredient-bar
    on the prompt bar.
    """
    if slot not in ("start", "end"):
        raise ValueError(f"slot '{slot}' is not valid. Options: start, end")
    page = await get_page()

    asset_id = file_path_or_id
    if Path(file_path_or_id).exists():
        asset_id = await upload_media(file_path_or_id)

    await close_overlays(page)
    target = page.locator(SEL_SLOT_START if slot == "start" else SEL_SLOT_END)
    if await target.count() == 0:
        # Uploading media and then switching to frames already drops it into the
        # first slot: the label is replaced by a thumbnail with a cancel button.
        # So a missing slot button means it is filled, not missing.
        filled = page.locator(f'{SEL_FRAME_BAR} button:has-text("cancel")')
        if await filled.count():
            print(f"  the {slot} frame slot is already filled")
            return asset_id
        raise RuntimeError(
            f"The '{slot}' frame slot is not on screen. Is the panel in frames "
            "sub-mode? (select_video_mode(mode='frames'))"
        )
    await target.first.click(force=True)
    await page.wait_for_timeout(2500)

    dialog = page.locator(SEL_FRAME_DIALOG)
    tail = asset_id[-40:]
    wanted = dialog.locator(f'img[src$="{tail}"]').filter(visible=True)
    picked = None
    for _ in range(5):
        if await wanted.count():
            picked = wanted.first
            break
        await page.wait_for_timeout(1500)
    if picked is None:
        # Picking an unrelated image would silently spend credits on the wrong shot.
        await page.keyboard.press("Escape")
        raise RuntimeError("The uploaded frame could not be identified in Flow's picker.")

    await picked.click(force=True)
    await page.wait_for_timeout(1500)

    add = page.locator(SEL_ADD_TO_PROMPT).filter(visible=True)
    try:
        await add.first.wait_for(state="visible", timeout=6000)
        await add.first.click(force=True)
        await page.wait_for_timeout(1200)
    except Exception:
        pass
    await close_overlays(page)
    return asset_id


async def get_canvas_count() -> int:
    """How many assets the project currently holds."""
    return len(await snapshot_assets())


async def capture_newest_asset_name(label: str, is_video: bool = False) -> str:
    """Store the most recent asset's id in the registry under 'label'."""
    assets = await snapshot_assets()
    if not assets:
        raise ValueError("The project has no assets to register.")
    kind = "video" if is_video else "image"
    candidates = [a for a in assets if a["kind"] == kind] or assets
    asset_id = candidates[0]["id"]
    capture_name(label, asset_id)
    return asset_id
