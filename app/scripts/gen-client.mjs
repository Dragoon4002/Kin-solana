// Gen: // Kin program IDL (solana/target/idl/kin.json) → Kit client in src/lib/solana/generated. Re-run after `anchor build`.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createFromRoot } from "codama";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";

const idl = JSON.parse(readFileSync(new URL("../../solana/target/idl/kin.json", import.meta.url), "utf8"));
await createFromRoot(rootNodeFromAnchor(idl)).accept(
  renderVisitor(fileURLToPath(new URL("../src/lib/solana", import.meta.url)), { generatedFolder: "generated", syncPackageJson: false }),
);
