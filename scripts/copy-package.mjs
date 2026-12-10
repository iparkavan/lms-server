import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const packageFile = fileURLToPath(new URL("../package.json", import.meta.url));
const distDirectory = fileURLToPath(new URL("../dist/", import.meta.url));
const distPackageFile = fileURLToPath(
  new URL("../dist/package.json", import.meta.url),
);

await mkdir(distDirectory, { recursive: true });
await copyFile(packageFile, distPackageFile);
