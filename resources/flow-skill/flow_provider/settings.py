"""
Configuration for the standalone Google Flow provider.

Bang Story selects a dedicated writable profile. Upstream dotenv, recording,
storage-state and arbitrary profile overrides are deliberately not supported.
"""
import os
from pathlib import Path

base_dir = Path(__file__).parent.parent.resolve()

# Show the browser (recommended: false, i.e. visible). Set true for CI.
FLOW_HEADLESS = False

# Only the main process chooses the profile root, after validating its name.
IS_CHECKOUT = (base_dir / ".claude-plugin" / "plugin.json").is_file()
DATA_DIR = Path(os.environ["BANG_STORY_FLOW_HOME"]).resolve()

# Chrome retains the login without a second JSON cookie cache.
FLOW_CHROME_PROFILE = str(DATA_DIR / "chrome")

# Legacy mode (unused): session via a storage_state JSON file.
FLOW_SESSION_FILE = ""

# Account details can appear in the browser viewport; recording is disabled.
FLOW_RECORD_DIR = ""
FLOW_RECORD_SIZE = os.getenv("FLOW_RECORD_SIZE", "1280x900")
