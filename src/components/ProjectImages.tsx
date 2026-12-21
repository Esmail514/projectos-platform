"use client";

import NextImage from "next/image";
import { Image, Upload } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import type { Language } from "@/lib/i18n";
import type { Project } from "@/types";

interface StoredImage {
  id: string;
  name: string;
  size: number;
  mime: string;
}

export function ProjectImages({
  project,
  lang,
  canUpload,
  canDelete,
}: {
  project: Project;
  lang: Language;
  canUpload: boolean;
  canDelete?: boolean;
}) {
  const ar = lang === "ar";
  const [total, setTotal] = useState(0);
  const [images, setImages] = useState<StoredImage[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const endpoint = "/api/v1/projects/" + encodeURIComponent(project.id) + "/db-images";

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint + "?limit=6&offset=" + page * 6, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load images");
        const result = await response.json();
        if (!controller.signal.aborted) {
          setImages(result.images);
          setTotal(result.total);
          if (!result.images.length && page) setPage(page - 1);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [endpoint, refresh, page]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setUploading(true);
    setUploadError(false);
    try {
      const response = await fetch(endpoint, { method: "POST", body: new FormData(form) });
      if (!response.ok) throw new Error("Could not upload image");
      form.reset();
      setPage(0);
      setLoadError(false);
      setRefresh((value) => value + 1);
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header className="rounded-2xl border border-cyber-border bg-cyber-card p-5 sm:p-7">
        <p className="mb-2 break-words text-sm text-cyber-glow">
          <bdi>{project.name}</bdi>
        </p>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-white">
          <Image className="size-5" aria-hidden="true" />
          {ar ? "صور قاعدة البيانات" : "Database images"}
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          {ar
            ? "تُحفَظ الصور داخل مخطط PostgreSQL الخاص بالمشروع. الصيغ المدعومة PNG وJPEG وWebP حتى 3 ميغابايت."
            : "Images are stored in the project's PostgreSQL schema. Upload PNG, JPEG, or WebP up to 3 MB."}
        </p>
      </header>
      {canUpload && (
        <form
          onSubmit={upload}
          className="flex flex-wrap items-end gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4"
          aria-busy={uploading}
        >
          <label className="min-w-0 flex-1 text-sm text-slate-200">
            {ar ? "اختر صورة" : "Choose an image"}
            <input
              name="image"
              type="file"
              required
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading}
              className="mt-2 block min-h-11 w-full max-w-sm rounded-lg border border-cyber-border p-2 text-sm file:me-3 file:rounded file:border-0 file:bg-violet-300/15 file:px-2 file:py-1 file:text-violet-100"
            />
          </label>
          <button
            type="submit"
            disabled={uploading}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <Upload className="size-4" aria-hidden="true" />
            {uploading ? (ar ? "جارٍ الرفع…" : "Uploading…") : ar ? "رفع الصورة" : "Upload image"}
          </button>
          {uploadError && (
            <p role="alert" className="w-full text-sm text-rose-200">
              {ar ? "تعذّر رفع الصورة. تحقّق من نوعها وحجمها." : "Could not upload the image. Check its type and size."}
            </p>
          )}
        </form>
      )}
      {loadError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-rose-200">
            {ar ? "تعذّر تحميل الصور." : "Could not load images."}
          </p>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              setLoadError(false);
              setRefresh((value) => value + 1);
            }}
          >
            {ar ? "إعادة المحاولة" : "Retry"}
          </button>
        </div>
      )}
      {!loadError && !images && (
        <ShimmerStatus
          label={ar ? "جارٍ تحميل الصور…" : "Loading images…"}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="overflow-hidden rounded-xl border border-cyber-border bg-cyber-card">
              <ShimmerBlock className="aspect-[4/3] w-full rounded-none" />
              <div className="px-4 py-3">
                <ShimmerBlock className="h-4 w-32" />
              </div>
            </div>
          ))}
        </ShimmerStatus>
      )}
      {!loadError && images && !images.length && (
        <p role="status" className="rounded-xl border border-cyber-border p-4 text-slate-300">
          {ar ? "لا توجد صور في هذا المشروع." : "This project has no images."}
        </p>
      )}
      {images && images.length > 0 && (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((image) => {
              const url = endpoint + "?id=" + encodeURIComponent(image.id);
              return (
                <li
                  key={image.id}
                  className="min-w-0 overflow-hidden rounded-xl border border-cyber-border bg-cyber-card"
                >
                  <a href={url} target="_blank" rel="noreferrer" className="block">
                    <NextImage
                      unoptimized
                      width={640}
                      height={480}
                      src={url}
                      alt=""
                      loading="lazy"
                      className="aspect-[4/3] w-full bg-cyber-dark object-contain"
                    />
                    <span className="block break-all px-4 py-3 text-sm text-white">
                      <bdi>{image.name}</bdi>
                    </span>
                  </a>
                  {canDelete && (
                    <button
                      className="studio-button m-2"
                      onClick={async () => {
                        if (confirm(ar ? "حذف الصورة؟" : "Delete image?")) {
                          const response = await fetch(url, { method: "DELETE" }).catch(() => null);
                          if (response?.ok) setRefresh((n) => n + 1);
                          else setLoadError(true);
                        }
                      }}
                    >
                      {ar ? "حذف" : "Delete"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {total > 6 && (
            <div className="flex gap-3">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
                className="min-h-11 rounded-lg border border-cyber-border px-3 disabled:opacity-50"
              >
                {ar ? "السابق" : "Previous"}
              </button>
              <button
                type="button"
                disabled={(page + 1) * 6 >= total}
                onClick={() => setPage(page + 1)}
                className="min-h-11 rounded-lg border border-cyber-border px-3 disabled:opacity-50"
              >
                {ar ? "التالي" : "Next"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
