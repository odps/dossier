// (Xperia fork) Writes src/lib/form-filler/bookmarklet-code.generated.ts, the
// "Fill with Dossier" bookmarklet's script: `yarn bookmarklet`.
import { writeFileSync } from "node:fs";

import { buildBookmarkletCode, GENERATED_FILE, generatedModule } from "../src/lib/form-filler/bookmarklet/build";

buildBookmarkletCode().then(
  (code) => {
    writeFileSync(GENERATED_FILE, generatedModule(code));
    console.log(`Wrote ${GENERATED_FILE} (${code.length} characters).`);
  },
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
