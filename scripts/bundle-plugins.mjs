// Run by `npm run build`, after tsc: bundles Baesian's Antigravity plugin into the package, at dist/plugins/antigravity/,
// with the shared hook code it imports beside it, for `baesian plugin antigravity` to install (B-es6k1, B-p4mgw).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleAntigravity } from "../dist/antigravity.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, "dist", "plugins", "antigravity");
bundleAntigravity(root, dest);
console.log(`dist/plugins/antigravity: Baesian's Antigravity plugin, bundled`);
