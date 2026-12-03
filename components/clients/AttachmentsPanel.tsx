"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import toast from "react-hot-toast";
import { File, Trash2, Upload } from "lucide-react";
import { getJson, sendForm, sendJson } from "@/lib/http";
import { fileUrl } from "@/lib/hooks/useDocuments";
import { useLocale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Attachment } from "@/types/database";

export function AttachmentsPanel({ clientId }: { clientId: string }) {
  const { locale, t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: attachments, mutate } = useSWR<Attachment[]>(`/api/clients/${clientId}/attachments`, getJson);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      await sendForm(`/api/clients/${clientId}/attachments`, form);
      mutate();
      toast.success(t.common.success);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.error);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleDelete(attachment: Attachment) {
    try {
      await sendJson(`/api/attachments/${attachment.id}`, "DELETE");
      mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.error);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">{t.client.attachments}</CardTitle>
        <Button size="sm" variant="outline" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <Upload className="h-4 w-4" />
          {locale === "ar" ? "رفع ملف" : "Upload"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
        />
      </CardHeader>
      <CardContent className="space-y-2">
        {(attachments ?? []).map((a) => (
          <div key={a.id} className="flex items-center justify-between rounded-md border border-border p-2 text-sm">
            <a href={fileUrl(a.file_id)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:underline">
              <File className="h-4 w-4 text-muted-foreground" />
              {a.file_name}
            </a>
            <Button size="icon" variant="ghost" onClick={() => handleDelete(a)}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        ))}
        {(attachments ?? []).length === 0 && <p className="text-sm text-muted-foreground">{t.common.noResults}</p>}
      </CardContent>
    </Card>
  );
}
