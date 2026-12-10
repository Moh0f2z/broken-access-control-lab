'use strict';

const { createSecureApp } = require('./app');

const PORT = Number(process.env.PORT || 3001);
const app = createSecureApp();

app.listen(PORT, () => {
  console.log('');
  console.log('  SECURE reference app is running');
  console.log(`  http://localhost:${PORT}`);
  console.log('');
  console.log('  Same users as the vulnerable app. Every request is authorized');
  console.log('  against the session and the exact object being returned.');
  console.log('');
});
