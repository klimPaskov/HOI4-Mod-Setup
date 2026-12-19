// The profile picture: choose an image, crop it to a square with a zoom and a
// position, and the client resizes it to PICTURE_SIZE pixels (webp, or
// png where the browser cannot write webp) before it is sent. The initials on
// the avatar colour stay the fallback. Every control is a native input, so the
// keyboard reaches all of it.

import { useEffect, useId, useRef, useState } from "react";
import { PICTURE_LIMIT, PICTURE_SIZE } from "../../accounts/client";
import type { Account, ApiError } from "../../accounts/client";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, describeError } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface Crop { zoom: number; x: number; y: number }

/** The source square for a crop: zoom 1 shows the whole short side, x and y (0 to 100) move it along the long side. */
export function cropSquare(width: number, height: number, crop: Crop): { sx: number; sy: number; size: number } {
  const size = Math.min(width, height) / Math.max(1, crop.zoom);
  const sx = (width - size) * (Math.min(100, Math.max(0, crop.x)) / 100);
  const sy = (height - size) * (Math.min(100, Math.max(0, crop.y)) / 100);
  return { sx, sy, size };
}

function draw(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop, pixels: number) {
  canvas.width = pixels; canvas.height = pixels;
  const context = canvas.getContext("2d");
  if (!context) return false;
  const { sx, sy, size } = cropSquare(image.naturalWidth, image.naturalHeight, crop);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, sx, sy, size, size, 0, 0, pixels, pixels);
  return true;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The picture at its final size: webp first, png when the browser writes no webp, smaller quality until it fits the limit. */
async function encode(image: HTMLImageElement, crop: Crop): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  if (!draw(canvas, image, crop, PICTURE_SIZE)) return null;
  for (const quality of [0.9, 0.8, 0.65, 0.5, 0.35]) {
    const webp = await toBlob(canvas, "image/webp", quality);
    if (webp && webp.type === "image/webp" && webp.size <= PICTURE_LIMIT) return webp;
    if (webp && webp.type !== "image/webp") break;
  }
  const png = await toBlob(canvas, "image/png");
  return png && png.size <= PICTURE_LIMIT ? png : null;
}

function problemOf(error: ApiError): string {
  // 404 or 405: the server has no picture route yet. 415 and 413 carry a message to show as it is.
  if (error.status === 404 || error.status === 405) return ACCOUNT_COPY.account.pictureUnavailable;
  if (error.status === 429) return ACCOUNT_COPY.account.pictureLimited;
  return describeError(error);
}

export function ProfilePicture({ account, offline, reasonId, onSaved }: { account: Account; offline: boolean; reasonId: string; onSaved: (previous: number | null) => void }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 50, y: 50 });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => { if (image && preview.current) draw(preview.current, image, crop, 160); }, [image, crop]);
  // The crop editor takes the focus when it opens, on its zoom slider.
  useEffect(() => { if (image) editor.current?.querySelector<HTMLInputElement>("input[type=range]")?.focus(); }, [image]);

  const choose = (file: File | undefined) => {
    setNote(null);
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { setNote({ tone: "error", text: copy.pictureType }); return; }
    const url = URL.createObjectURL(file);
    const loaded = new Image();
    loaded.onload = () => { setCrop({ zoom: 1, x: 50, y: 50 }); setImage(loaded); URL.revokeObjectURL(url); };
    loaded.onerror = () => { setNote({ tone: "error", text: copy.pictureType }); URL.revokeObjectURL(url); };
    loaded.src = url;
  };
  const save = async (picture: Blob | null) => {
    setBusy(true); setNote(null);
    const previous = account.picture_version ?? null;
    const result = await controller.setPicture(picture);
    setBusy(false);
    if (result.ok) { setImage(null); setNote({ tone: "success", text: picture ? copy.pictureSaved : copy.pictureRemoved }); onSaved(previous); }
    else setNote({ tone: "error", text: problemOf(result.error) });
  };
  const use = async () => {
    if (!image) return;
    const picture = await encode(image, crop);
    if (!picture) { setNote({ tone: "error", text: copy.pictureTooLarge }); return; }
    await save(picture);
  };
  const waits = offline || busy;

  return <div className="account-picture">
    <span className="field-label" id={`${id}-label`}>{copy.picture}</span>
    {!image && <div className="button-row account-actions">
      <input ref={input} id={`${id}-file`} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/gif" tabIndex={-1} onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ""; }} />
      <button type="button" className="button secondary" disabled={waits} aria-describedby={offline ? reasonId : `${id}-hint`} onClick={() => input.current?.click()}>{account.picture_version != null ? copy.pictureChange : copy.pictureChoose}</button>
      {account.picture_version != null && <button type="button" className="button secondary" disabled={waits} aria-describedby={offline ? reasonId : undefined} onClick={() => void save(null)}>{copy.pictureRemove}</button>}
    </div>}
    {!image && <span id={`${id}-hint`} className="muted">{copy.pictureHint}</span>}
    {image && <div ref={editor} className="account-crop" role="group" aria-labelledby={`${id}-label`}>
      <canvas ref={preview} className="account-crop-preview" width={160} height={160} role="img" aria-label={copy.picturePreview} />
      <div className="account-crop-controls">
        <label className="field-label" htmlFor={`${id}-zoom`}>{copy.pictureZoom}</label>
        <input id={`${id}-zoom`} type="range" min={1} max={4} step={0.05} value={crop.zoom} onChange={(event) => setCrop({ ...crop, zoom: Number(event.target.value) })} />
        {image.naturalWidth !== image.naturalHeight || crop.zoom > 1 ? <>
          <label className="field-label" htmlFor={`${id}-x`}>{copy.pictureLeftRight}</label>
          <input id={`${id}-x`} type="range" min={0} max={100} step={1} value={crop.x} onChange={(event) => setCrop({ ...crop, x: Number(event.target.value) })} />
          <label className="field-label" htmlFor={`${id}-y`}>{copy.pictureUpDown}</label>
          <input id={`${id}-y`} type="range" min={0} max={100} step={1} value={crop.y} onChange={(event) => setCrop({ ...crop, y: Number(event.target.value) })} />
        </> : null}
        <div className="button-row account-actions">
          <button type="button" className="button secondary" disabled={waits} aria-describedby={offline ? reasonId : undefined} onClick={() => void use()}>{busy ? copy.pictureSaving : copy.pictureUse}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => setImage(null)}>{copy.cancel}</button>
        </div>
      </div>
    </div>}
    {note && <AccountMessage tone={note.tone} heading={note.text} compact />}
  </div>;
}
