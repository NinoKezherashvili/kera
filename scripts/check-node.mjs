const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error(`\nKera needs Node.js 22.12 or newer. You have ${process.versions.node}.\nInstall the LTS version from https://nodejs.org, quit Terminal, open it again and retry.\n`);
  process.exit(1);
}
