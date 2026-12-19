import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const brainTarget = 'C:/Users/Siddharth Pandya/.gemini/antigravity/brain/5275c60e-fb57-4848-baf8-a87b9743ebd5/ipo-mint-targeted-reconciliation-verified.zip';
const workspaceTarget = 's:/AI Application/IPO-Mint v1.0/ipo-mint-targeted-reconciliation-verified.zip';

if (fs.existsSync(brainTarget)) fs.unlinkSync(brainTarget);

const args = [
  'tar',
  '-a',
  '-c',
  '-f',
  `"${brainTarget}"`,
  '--exclude="node_modules"',
  '--exclude="dist"',
  '--exclude=".git"',
  '--exclude=".env*"',
  '--exclude="*.tsbuildinfo"',
  '--exclude="*.log"',
  '--exclude="*.zip"',
  '--exclude="sebi_pdfs"',
  '--exclude=".expo"',
  '--exclude="snapshots"',
  '--exclude="backups"',
  'artifacts/api-server',
  'artifacts/mobile',
  'lib',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'tsconfig.base.json',
  '.npmrc'
].join(' ');

console.log('Archiving to:', brainTarget);
execSync(args, { stdio: 'inherit' });

fs.copyFileSync(brainTarget, workspaceTarget);
console.log('Archive copied to:', workspaceTarget);
console.log('File size:', fs.statSync(brainTarget).size, 'bytes');

