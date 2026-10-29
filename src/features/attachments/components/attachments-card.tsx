"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileIcon, PaperclipIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { deleteAttachment, recordAttachment } from "../actions";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TYPES, attachmentPath } from "../schemas";

type Item = { id: string; file_name: string; content_type: string; size_bytes: number; url: string | null };

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// Receipts and supporting files. The browser uploads straight to the private bucket with the
// user's session; the server action then records it.
export function AttachmentsCard({
  orgSlug,
  organizationId,
  documentId,
  attachments,
  canAttach,
}: {
  orgSlug: string;
  organizationId: string;
  documentId: string;
  attachments: Item[];
  canAttach: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [pending, startTransition] = useTransition();

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    const supabase = createClient();
    for (const file of Array.from(files)) {
      if (!(ATTACHMENT_TYPES as readonly string[]).includes(file.type)) {
        toast.error(`${file.name}: attach a JPG, PNG, WebP, HEIC image or a PDF`);
        continue;
      }
      if (file.size > ATTACHMENT_MAX_BYTES) {
        toast.error(`${file.name} is larger than 10 MB`);
        continue;
      }
      const path = attachmentPath(organizationId, documentId, file.name, crypto.randomUUID());
      const { error } = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type });
      if (error) {
        toast.error(`${file.name} could not be uploaded`);
        continue;
      }
      const result = await recordAttachment(orgSlug, documentId, { storagePath: path, fileName: file.name, contentType: file.type, sizeBytes: file.size });
      if (!result.ok) toast.error(result.error);
    }
    setUploading(false);
    if (input.current) input.current.value = "";
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Attachments</CardTitle>
        {canAttach ? (
          <CardAction>
            <Button variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()}>
              <PaperclipIcon />
              {uploading ? "Uploading…" : "Attach"}
            </Button>
            <input
              ref={input}
              type="file"
              className="sr-only"
              accept={ATTACHMENT_TYPES.join(",")}
              multiple
              aria-label="Attach files"
              onChange={(e) => void upload(e.target.files)}
            />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No receipts or files attached.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2">
                <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-primary hover:underline">
                    {a.file_name}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{a.file_name}</span>
                )}
                <span className="shrink-0 text-xs text-muted-foreground">{size(a.size_bytes)}</span>
                {canAttach ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${a.file_name}`}
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const result = await deleteAttachment(orgSlug, a.id);
                        if (result.ok) toast.success("Attachment removed");
                        else toast.error(result.error);
                      })
                    }
                  >
                    <Trash2Icon />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
