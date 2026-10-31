"""Exercise bundled selectors against a real DOM; no profile or network access."""
import asyncio
import os
from pathlib import Path
import sys
import tempfile

TEMP = tempfile.TemporaryDirectory()
os.environ["BANG_STORY_FLOW_HOME"] = TEMP.name
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "resources/flow-skill"))
from playwright.async_api import async_playwright
from flow_provider import canvas, configure, project, prompt


async def verify(page):
    await page.set_content('''
        <style>flow-base-prompt-box, flow-credit-cost-label { display: block; }</style>
        <button style="display:none">Proyecto nuevo</button>
        <button id="new-project">add Project baru</button>
        <flow-base-prompt-box style="display:none">
          <button aria-label="Configuración">tune</button>
          <div contenteditable="true">hidden prompt</div>
          <button aria-label="Iniciar generación">arrow_forward</button>
          <button aria-label="Agregar ingredientes al cuadro de instrucción">add</button>
          <flow-credit-cost-label>0 créditos</flow-credit-cost-label>
        </flow-base-prompt-box>
        <flow-base-prompt-box>
          <button id="settings" aria-label="Configuración">tune</button>
          <div id="prompt" contenteditable="true">visible prompt</div>
          <button id="submit" aria-label="Iniciar generación">arrow_forward</button>
          <button id="add" aria-label="Agregar ingredientes al cuadro de instrucción">add</button>
          <flow-credit-cost-label>20 créditos</flow-credit-cost-label>
        </flow-base-prompt-box>
    ''')
    assert await project.new_project_button(page).get_attribute("id") == "new-project"
    for selector, expected in ((configure.SEL_CONFIG_BTN, "settings"),
                               (prompt.SEL_PROMPT, "prompt"),
                               (prompt.SEL_SUBMIT, "submit"),
                               (canvas.SEL_ADD_MENU, "add")):
        assert await page.locator(selector).first.get_attribute("id") == expected, selector
    assert await configure.read_planned_cost(page) == 20
    await project.require_direct_composer(page)
    await page.evaluate("() => { const agent = document.createElement('flow-creative-agent-prompt-box'); agent.textContent = 'agent prompt'; document.body.append(agent); }")
    try:
        await project.require_direct_composer(page)
    except RuntimeError as error:
        assert str(error) == "FLOW_AGENT_MODE"
    else:
        raise AssertionError("Agent composer must be refused")
    await page.evaluate('''() => {
        const panel = document.createElement('flow-agent-panel');
        const close = document.createElement('button');
        close.setAttribute('aria-label', 'Cerrar');
        close.textContent = 'close';
        close.onclick = () => panel.remove();
        panel.append(close);
        document.body.append(panel);
        const chip = document.createElement('flow-agent-mode-toggle-chip');
        const button = document.createElement('button');
        button.textContent = 'Agente';
        button.setAttribute('aria-pressed', 'true');
        button.dataset.clicks = '0';
        button.onclick = () => {
            button.dataset.clicks = String(Number(button.dataset.clicks) + 1);
            button.setAttribute('aria-pressed', 'false');
            document.querySelector('flow-creative-agent-prompt-box').remove();
        };
        chip.append(button);
        document.body.append(chip);
    }''')
    await project.prepare_direct_composer(page)
    await project.prepare_direct_composer(page)
    assert await page.locator('flow-agent-mode-toggle-chip button').get_attribute('data-clicks') == '1'
    await page.evaluate('''() => {
        const overlay = document.createElement('div');
        overlay.className = 'cdk-overlay-pane';
        overlay.style.display = 'none';
        const radio = document.createElement('button');
        radio.setAttribute('role', 'radio');
        radio.textContent = 'image Imagen';
        overlay.append(radio, document.querySelector('flow-base-prompt-box:not([style]) flow-credit-cost-label'));
        document.body.append(overlay);
        document.querySelector('#settings').onclick = () => overlay.style.display = 'block';
        document.addEventListener('keydown', e => { if(e.key === 'Escape') overlay.style.display = 'none'; });
    }''')
    assert await configure.read_planned_cost(page) == 20
    assert not await page.locator('.cdk-overlay-pane').is_visible()
    await page.set_content('''
        <flow-base-prompt-box>
          <flow-ingredient-bar><button>Iniciar</button><button>Finalizar</button></flow-ingredient-bar>
        </flow-base-prompt-box>
        <button aria-label="Agregar menú de contenido multimedia" onclick="document.querySelector('#upload').style.display='block'">add</button>
        <button id="upload" role="menuitem" style="display:none">upload Subir</button>
    ''')
    await canvas._open_add_menu(page)
    assert await page.locator(canvas.SEL_UPLOAD).filter(visible=True).count() == 1
    assert await page.locator(canvas.SEL_SLOT_START).count() == 1
    print("Real DOM checks passed: Indonesian home button, hidden duplicates, disabling agent once, reopening and closing the visible price quote.", flush=True)


async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(channel="chrome", headless=True, chromium_sandbox=True)
        try:
            page = await browser.new_page()
            await page.route("**/*", lambda route: route.abort())
            await verify(page)
        finally:
            await browser.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    finally:
        TEMP.cleanup()
