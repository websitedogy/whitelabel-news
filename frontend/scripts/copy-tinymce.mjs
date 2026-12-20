import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = fileURLToPath(new URL("../", import.meta.url));
const source = resolve(frontendRoot, "node_modules", "tinymce");
const destination = resolve(frontendRoot, "public", "tinymce");

if (!existsSync(source)) {
  throw new Error("TinyMCE is not installed. Run npm install first.");
}

mkdirSync(dirname(destination), { recursive: true });
rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });
console.log("Copied self-hosted TinyMCE assets to public/tinymce.");
