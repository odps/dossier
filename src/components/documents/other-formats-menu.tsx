"use client";

import { useState } from "react";

import { toast } from "@/components/toast";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { copyText } from "@/lib/copy-text";
import { messages } from "@/lib/messages";
import { saveFile } from "@/lib/save-file";

import { fileNameFrom } from "./download-pdf-button";

/**
 * (Xperia fork) Next to Download PDF: the document as a Word file or plain
 * text (/api/document-file), for job portals that read those better, and its
 * text copied for a "paste your resume" box. `query` says which document, as
 * /api/pdf takes it: "doc=base&profile=…" or "doc=resume&application=…".
 */
export function OtherFormatsMenu({
  query,
  what,
  copy,
  variant = "secondary",
  size = "md",
}: {
  query: string;
  /** "resume", "tailored resume" or "cover letter", for the labels and toasts. */
  what: string;
  /** The document as plain text, for Copy as text; without it there's no such item. */
  copy?: () => string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [busy, setBusy] = useState(false);

  const download = async (format: "docx" | "txt") => {
    setBusy(true);
    try {
      const response = await fetch(`/api/document-file?${query}&format=${format}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        toast(body?.error ?? messages.unexpected);
        return;
      }
      saveFile(await response.blob(), fileNameFrom(response.headers.get("content-disposition")) ?? `document.${format}`);
    } catch {
      toast(messages.offline);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size={size} aria-disabled={busy || undefined} className="data-[state=open]:text-ink">
          Other formats
          <span aria-hidden="true" className="text-[10px]">
            ▼
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>For job portals that read these better than a PDF</DropdownMenuLabel>
        <DropdownMenuItem disabled={busy} onSelect={() => void download("docx")}>
          Word file (.docx)
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => void download("txt")}>
          Plain text (.txt)
        </DropdownMenuItem>
        {copy && (
          <DropdownMenuItem
            onSelect={async () =>
              toast((await copyText(copy())) ? `Copied the ${what} as plain text.` : "That didn't copy. Download it as plain text instead.")
            }
          >
            Copy as plain text
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
