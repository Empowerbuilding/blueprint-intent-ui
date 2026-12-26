'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ProjectSiteInfoView, SiteDocSlot, SiteDocView } from '@/lib/site-info'

const CENTRAL_TZ = 'America/Chicago'
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

function formatCentralStamp(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const datePart = d.toLocaleDateString('en-US', {
    timeZone: CENTRAL_TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  const timePart = d.toLocaleTimeString('en-US', {
    timeZone: CENTRAL_TZ,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
  return `${datePart}, ${timePart}`
}

function formatFileSize(bytes: number | null | undefined): string {
  const n = Number(bytes || 0)
  if (!n || n <= 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

export function SiteInfoCard({
  projectId,
  initial,
}: {
  projectId: string
  initial: ProjectSiteInfoView
}) {
  const router = useRouter()
  const [info, setInfo] = useState<ProjectSiteInfoView>(initial)
  const [street, setStreet] = useState(initial.address.street)
  const [city, setCity] = useState(initial.address.city)
  const [stateVal, setStateVal] = useState(initial.address.state)
  const [zip, setZip] = useState(initial.address.zip)
  const [dirtyAddress, setDirtyAddress] = useState(false)

  const [savingAddress, setSavingAddress] = useState(false)
  const [addressNotice, setAddressNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)

  const [uploadingSlot, setUploadingSlot] = useState<SiteDocSlot | null>(null)
  const [slotNotice, setSlotNotice] = useState<Record<SiteDocSlot, { tone: 'ok' | 'err'; text: string } | null>>({
    survey: null,
    sketch: null,
  })

  // Keep synced with server refreshes when the person is not in the middle of editing the address.
  useEffect(() => {
    setInfo(initial)
    if (!dirtyAddress) {
      setStreet(initial.address.street)
      setCity(initial.address.city)
      setStateVal(initial.address.state)
      setZip(initial.address.zip)
    }
  }, [initial, dirtyAddress])

  async function handleSaveAddress(e: FormEvent) {
    e.preventDefault()
    setSavingAddress(true)
    setAddressNotice(null)
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site-info`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          street,
          city,
          state: stateVal,
          zip,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        site_info?: ProjectSiteInfoView
      } | null
      if (!res.ok || !data?.ok || !data.site_info) {
        setAddressNotice({ tone: 'err', text: data?.error || `Could not save address (HTTP ${res.status}).` })
        return
      }
      setInfo(data.site_info)
      setStreet(data.site_info.address.street)
      setCity(data.site_info.address.city)
      setStateVal(data.site_info.address.state)
      setZip(data.site_info.address.zip)
      setDirtyAddress(false)
      setAddressNotice({ tone: 'ok', text: 'Lot address saved.' })
      router.refresh()
    } catch {
      setAddressNotice({ tone: 'err', text: 'Network error while saving lot address.' })
    } finally {
      setSavingAddress(false)
    }
  }

  async function handleUpload(slot: SiteDocSlot, fileList: FileList | null) {
    const file = fileList?.[0]
    if (!file) return
    setSlotNotice((prev) => ({ ...prev, [slot]: null }))
    if (file.size > MAX_UPLOAD_BYTES) {
      setSlotNotice((prev) => ({
        ...prev,
        [slot]: { tone: 'err', text: 'File is too large (maximum 20 MB).' },
      }))
      return
    }
    setUploadingSlot(slot)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/site-info/${slot}`, {
        method: 'POST',
        body: form,
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        site_info?: ProjectSiteInfoView
      } | null
      if (!res.ok || !data?.ok || !data.site_info) {
        setSlotNotice((prev) => ({
          ...prev,
          [slot]: { tone: 'err', text: data?.error || `Upload refused (HTTP ${res.status}).` },
        }))
        return
      }
      setInfo(data.site_info)
      setSlotNotice((prev) => ({
        ...prev,
        [slot]: {
          tone: 'ok',
          text: slot === 'survey' ? 'Survey / plat saved.' : 'Rough sketch saved.',
        },
      }))
      router.refresh()
    } catch {
      setSlotNotice((prev) => ({
        ...prev,
        [slot]: { tone: 'err', text: 'Network error during file upload.' },
      }))
    } finally {
      setUploadingSlot(null)
    }
  }

  const hasAddress = Boolean(info.address.formatted)
  const completedCount = Number(hasAddress) + Number(Boolean(info.survey)) + Number(Boolean(info.sketch))

  return (
    <section id="site-info" className="card p-5 space-y-5 scroll-mt-20" data-testid="site-info-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="text-xs uppercase tracking-wide text-slate-400">Site information</span>
          <span
            className={
              'pill ' +
              (completedCount === 3 ? 'pill-green' : completedCount > 0 ? 'pill-amber' : 'pill-outline')
            }
          >
            {completedCount}/3 on file
          </span>
          {hasAddress && (
            <span className="text-sm font-medium text-white break-words min-w-0" data-testid="site-formatted-address">
              {info.address.formatted}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">
            Private to this project · for the A100.2 site plan
          </span>
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/canvas?room=SITE&edit=1`}
            className="btn-secondary-sm"
            data-testid="site-info-open-editor"
          >
            Edit Site Plan on Map
          </Link>
        </div>
      </div>

      {/* 1. Lot address */}
      <form onSubmit={handleSaveAddress} className="space-y-3" data-testid="site-address-form">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">1. Lot address</span>
          {info.address.updated_at && (
            <span className="text-[11px] text-slate-400">
              Saved {formatCentralStamp(info.address.updated_at)}
              {info.address.updated_by ? ` by ${info.address.updated_by}` : ''}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <label className="block sm:col-span-5 min-w-0">
            <span className="block text-[11px] text-slate-400 mb-1">Street</span>
            <input
              name="street"
              value={street}
              onChange={(e) => {
                setStreet(e.target.value)
                setDirtyAddress(true)
              }}
              placeholder="1420 Ranch Road 1376"
              maxLength={200}
              className="field"
              data-testid="site-street"
            />
          </label>
          <label className="block sm:col-span-3 min-w-0">
            <span className="block text-[11px] text-slate-400 mb-1">City</span>
            <input
              name="city"
              value={city}
              onChange={(e) => {
                setCity(e.target.value)
                setDirtyAddress(true)
              }}
              placeholder="Fredericksburg"
              maxLength={120}
              className="field"
              data-testid="site-city"
            />
          </label>
          <label className="block sm:col-span-2 min-w-0">
            <span className="block text-[11px] text-slate-400 mb-1">State</span>
            <input
              name="state"
              value={stateVal}
              onChange={(e) => {
                setStateVal(e.target.value)
                setDirtyAddress(true)
              }}
              placeholder="TX"
              maxLength={40}
              className="field"
              data-testid="site-state"
            />
          </label>
          <label className="block sm:col-span-2 min-w-0">
            <span className="block text-[11px] text-slate-400 mb-1">ZIP</span>
            <input
              name="zip"
              value={zip}
              onChange={(e) => {
                setZip(e.target.value)
                setDirtyAddress(true)
              }}
              placeholder="78624"
              maxLength={20}
              className="field"
              data-testid="site-zip"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={savingAddress}
            className="btn-secondary-sm"
            data-testid="site-save-address"
          >
            {savingAddress ? 'Saving…' : 'Save address'}
          </button>
          {addressNotice && (
            <span
              className={'text-xs ' + (addressNotice.tone === 'ok' ? 'text-emerald-300' : 'text-red-300')}
              data-testid="site-address-notice"
            >
              {addressNotice.text}
            </span>
          )}
        </div>
      </form>

      {/* 2. Survey / plat & 3. Rough sketch */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 pt-1 border-t border-bh-border">
        <DocSlotPanel
          numberLabel="2. Survey or plat"
          hint="One picture or PDF of the lot survey or recorded plat (PDF, PNG, JPG, WEBP · max 20 MB)."
          accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
          slot="survey"
          doc={info.survey}
          uploading={uploadingSlot === 'survey'}
          notice={slotNotice.survey}
          showDownload
          onSelect={(files) => handleUpload('survey', files)}
        />
        <DocSlotPanel
          numberLabel="3. Rough sketch"
          hint="Photo or scan of a hand sketch showing rough placements of the house, roads and utilities (PNG, JPG, WEBP · max 20 MB)."
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          slot="sketch"
          doc={info.sketch}
          uploading={uploadingSlot === 'sketch'}
          notice={slotNotice.sketch}
          showDownload={false}
          onSelect={(files) => handleUpload('sketch', files)}
        />
      </div>
    </section>
  )
}

function DocSlotPanel({
  numberLabel,
  hint,
  accept,
  slot,
  doc,
  uploading,
  notice,
  showDownload,
  onSelect,
}: {
  numberLabel: string
  hint: string
  accept: string
  slot: SiteDocSlot
  doc: SiteDocView | null
  uploading: boolean
  notice: { tone: 'ok' | 'err'; text: string } | null
  showDownload: boolean
  onSelect: (files: FileList | null) => void
}) {
  const isImage = Boolean(doc?.mime_type?.startsWith('image/'))
  const cacheBust = doc?.uploaded_at ? `?v=${encodeURIComponent(doc.uploaded_at)}` : ''

  return (
    <div
      className="rounded-lg border border-bh-border bg-bh-black/60 p-4 space-y-3 min-w-0 flex flex-col justify-between"
      data-testid={`site-${slot}-panel`}
    >
      <div className="space-y-2 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{numberLabel}</span>
          {doc ? (
            <span className="pill pill-green">{doc.mime_type === 'application/pdf' ? 'PDF' : 'Picture'}</span>
          ) : (
            <span className="pill pill-outline">None yet</span>
          )}
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">{hint}</p>

        {doc && (
          <div className="rounded-lg border border-bh-border/80 bg-bh-panel p-3 space-y-2.5 min-w-0">
            {isImage && (
              <a
                href={doc.open_url}
                target="_blank"
                rel="noreferrer"
                className="block overflow-hidden rounded border border-bh-border bg-bh-black"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${doc.open_url}${cacheBust}`}
                  alt={doc.file_name}
                  className="max-h-40 w-full object-contain"
                  data-testid={`site-${slot}-preview`}
                />
              </a>
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-white break-all" data-testid={`site-${slot}-filename`}>
                {doc.file_name}
              </div>
              <div className="text-[11px] text-slate-400" data-testid={`site-${slot}-meta`}>
                {formatFileSize(doc.size_bytes)}
                {doc.uploaded_at ? ` · Added ${formatCentralStamp(doc.uploaded_at)}` : ''}
                {doc.uploaded_by ? ` by ${doc.uploaded_by}` : ''}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {doc && (
            <a
              href={doc.open_url}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary-sm"
              data-testid={`site-${slot}-open`}
            >
              Open
            </a>
          )}
          {doc && showDownload && (
            <a
              href={doc.download_url}
              className="btn-secondary-sm"
              data-testid={`site-${slot}-download`}
            >
              Download
            </a>
          )}
          <label className="btn-secondary-sm cursor-pointer">
            {uploading
              ? 'Uploading…'
              : doc
                ? 'Replace'
                : slot === 'survey'
                  ? 'Upload survey / plat'
                  : 'Upload sketch'}
            <input
              type="file"
              accept={accept}
              disabled={uploading}
              className="hidden"
              data-testid={`site-${slot}-input`}
              onChange={(e) => {
                onSelect(e.target.files)
                e.currentTarget.value = ''
              }}
            />
          </label>
        </div>
        {notice && (
          <div
            className={'text-xs ' + (notice.tone === 'ok' ? 'text-emerald-300' : 'text-red-300')}
            data-testid={`site-${slot}-notice`}
          >
            {notice.text}
          </div>
        )}
      </div>
    </div>
  )
}
