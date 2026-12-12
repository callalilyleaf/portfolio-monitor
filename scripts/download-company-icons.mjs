import { mkdir, writeFile } from "node:fs/promises";

const assets = [
  {
    file: "dropbox.png",
    url: "https://cdn.prod.website-files.com/66c503d081b2f012369fc5d2/674000d6c0a42d41f8c331be_dropbox-2-logo-png-transparent.png",
  },
  {
    file: "meta.svg",
    url: "https://static.xx.fbcdn.net/rsrc.php/yf/r/-7pQO6hUGK_.svg",
  },
  {
    file: "netflix.png",
    url: "https://assets.nflxext.com/us/ffe/siteui/common/icons/nficon2016.png",
  },
  {
    file: "apple.png",
    url: "https://www.apple.com/apple-touch-icon.png",
  },
];

await mkdir("public/company-icons", { recursive: true });
for (const asset of assets) {
  const response = await fetch(asset.url);
  if (!response.ok) throw new Error(`Official asset download failed: ${asset.file}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const signature = bytes.subarray(0, 256).toString("utf8").toLowerCase();
  if (asset.file.endsWith(".svg") && !signature.includes("<svg"))
    throw new Error(`Unexpected SVG content: ${asset.file}`);
  if (
    asset.file.endsWith(".png") &&
    !(bytes[0] === 0x89 && bytes.subarray(1, 4).toString() === "PNG")
  )
    throw new Error(`Unexpected PNG content: ${asset.file}`);
  await writeFile(`public/company-icons/${asset.file}`, bytes);
  console.log(`Saved ${asset.file} (${bytes.length} bytes)`);
}
