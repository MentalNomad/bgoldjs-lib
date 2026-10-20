const fs = require('fs');
const path = require('path');

const updateRequires = (filePath) => {
  let content = fs.readFileSync(filePath, 'utf8');
  //replace local imports eg. require("./ecpair.js") to require("ecpair.cjs")
  content = content.replace(/require\('\.\/([^']*)\.js'\)/g, "require('./$1.cjs')");
  content = content.replace(/require\('\.\.\/([^']*)\.js'\)/g, "require('../$1.cjs')");

  fs.writeFileSync(filePath, content, 'utf8');
};

const processFiles = (dir) => {
  fs.readdirSync(dir).forEach((file) => {
    const filePath = path.join(dir, file);
    if (fs.lstatSync(filePath).isDirectory()) {
      processFiles(filePath);
    } else if (filePath.endsWith('.js')) {
      const cjsPath = filePath.slice(0, -3) + '.cjs';
      fs.renameSync(filePath, cjsPath);
      updateRequires(cjsPath);
    } else if (filePath.endsWith('.cjs')) {
      updateRequires(filePath);
    } else if (filePath.endsWith('.d.ts')) {
      // bip174 ships ESM-interpreted declarations for its dual runtime entry
      // points. These declaration-only imports must state their resolution
      // mode when our consumer uses CommonJS under NodeNext (TS 5.5+).
      const content = fs.readFileSync(filePath, 'utf8').replace(
        /^import\s+(?:type\s+)?(\{[^}]*\})\s+from\s+(['"]bip174['"]);/gm,
        'import type $1 from $2 with { "resolution-mode": "import" };',
      );
      fs.writeFileSync(filePath, content, 'utf8');
    }
  });
};

const dir = path.join(__dirname, 'src', 'cjs');
processFiles(dir);
// Declarations beside .cjs output must also be interpreted as CommonJS by
// TypeScript's NodeNext resolver. ESM has its own declarations from tsconfig.
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"commonjs"}\n');
