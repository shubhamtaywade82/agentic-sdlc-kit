// Kit finds the user's standing approvals through the account record, which no environment variable can
// change. Without this, a test would read and write the developer's real approvals file.
import os from 'node:os';

const account = os.userInfo();
os.userInfo = () => ({ ...account, homedir: '/nonexistent/agentic-sdlc-kit-test-home' });
