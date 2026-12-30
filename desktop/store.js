// What the desktop part remembers between two starts (chosen files, the backup): one small JSON file in the app's own data folder.
const fs = require('fs');
const path = require('path');

/** @returns {{ data: object, save: () => void }}  `save` writes all of it or nothing */
const openStore = (file) => {
  let data = {};
  try { const got = JSON.parse(fs.readFileSync(file, 'utf8')); if (got && typeof got === 'object' && !Array.isArray(got)) data = got; }
  catch (err) { if (err.code !== 'ENOENT') { try { fs.renameSync(file, `${file}.damaged`); } catch { /* it is written anew all the same */ } } }
  const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.new`, JSON.stringify(data)); fs.renameSync(`${file}.new`, file); };
  return { data, save };
};

module.exports = { openStore };
