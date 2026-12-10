'use strict';

const { createVulnerableApp } = require('./app');

const PORT = Number(process.env.PORT || 3000);
const app = createVulnerableApp();

app.listen(PORT, () => {
  console.log('');
  console.log('  VULNERABLE lab is running');
  console.log(`  http://localhost:${PORT}`);
  console.log('');
  console.log('  Demo users (password follows the username, e.g. alice/alice123):');
  console.log('    alice   / alice123   (user, id 10)');
  console.log('    bob     / bob123     (user, id 9)');
  console.log('    charlie / charlie123 (admin, id 1)');
  console.log('');
  console.log('  This app is intentionally insecure. Run it locally only.');
  console.log('');
});
