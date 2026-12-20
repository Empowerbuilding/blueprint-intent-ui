'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export interface MoreMenuItem {
  href: string
  label: string
  children?: ReadonlyArray<{ href: string; label: string }>
}

export const MORE_MENU_ITEMS: ReadonlyArray<MoreMenuItem> = [
  { href: '/decisions', label: 'Decisions' },
  { href: '/projects', label: 'Projects' },
  { href: '/canvas', label: 'Canvas' },
  {
    href: '/rulebook/checks',
    label: 'Rulebook',
    children: [
      { href: '/rulebook/defaults', label: 'Defaults' },
      { href: '/rulebook/kinds', label: 'Kinds of work' },
      { href: '/rulebook/model-checks', label: 'Model checks' },
      { href: '/rulebook/standards', label: 'Standards' },
    ],
  },
  { href: '/library', label: 'Library' },
  { href: '/learnings', label: 'Learnings' },
  {
    href: '/blueprint',
    label: 'Blueprint',
    children: [
      { href: '/blueprint/capabilities', label: 'Capabilities' },
      { href: '/blueprint/lessons', label: 'Lessons' },
      { href: '/blueprint/patterns', label: 'Patterns' },
    ],
  },
]

export const MORE_MENU_HREFS: ReadonlyArray<string> = MORE_MENU_ITEMS.flatMap((item) => [
  item.href,
  ...(item.children?.map((child) => child.href) ?? []),
])

function isItemActive(pathname: string, href: string): boolean {
  if (href === '/canvas') return pathname === '/canvas' || /^\/projects\/[^/]+\/canvas(?:\/|$)/.test(pathname)
  if (href === '/projects') {
    return pathname === '/projects' || (pathname.startsWith('/projects/') && !/^\/projects\/[^/]+\/canvas(?:\/|$)/.test(pathname))
  }
  if (href === '/blueprint' || href === '/rulebook/checks') return pathname === href
  return pathname === href || pathname.startsWith(href + '/')
}

export function MainNav({ initialOpen = false }: { initialOpen?: boolean } = {}) {
  const pathname = usePathname() || '/'
  const [open, setOpen] = useState(initialOpen)
  const wrapRef = useRef<HTMLElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const lastPathRef = useRef(pathname)

  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname
      setOpen(false)
    }
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onMouseDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <nav ref={wrapRef} className="relative flex items-center sm:justify-end text-sm" aria-label="Primary">
      <button
        ref={buttonRef}
        type="button"
        data-testid="more-button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setOpen((prev) => !prev)
          } else if (e.key === 'Escape' && open) {
            e.preventDefault()
            setOpen(false)
          }
        }}
        className={
          'rounded-lg border px-3 py-1.5 font-medium transition-colors ' +
          (open
            ? 'border-slate-500 bg-bh-card text-white'
            : 'border-bh-border bg-bh-card text-slate-300 hover:border-slate-500 hover:text-white')
        }
      >
        More
      </button>

      {open && (
        <div
          role="menu"
          data-testid="more-menu"
          className="absolute left-0 sm:left-auto sm:right-0 top-full z-50 mt-2 w-60 rounded-xl border border-bh-border bg-bh-panel p-1.5 shadow-xl"
        >
          {MORE_MENU_ITEMS.map((item) => {
            const active = isItemActive(pathname, item.href)
            return (
              <div key={item.href}>
                <Link
                  href={item.href}
                  role="menuitem"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                  className={
                    'block rounded-lg px-3 py-1.5 text-sm transition-colors ' +
                    (active ? 'bg-bh-card text-white font-medium' : 'text-slate-300 hover:bg-bh-card hover:text-white')
                  }
                >
                  {item.label}
                </Link>
                {item.children && item.children.length > 0 && (
                  <div className="mb-1 pl-4">
                    {item.children.map((child) => {
                      const childActive = isItemActive(pathname, child.href)
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          role="menuitem"
                          aria-current={childActive ? 'page' : undefined}
                          onClick={() => setOpen(false)}
                          className={
                            'block rounded-md px-3 py-1 text-xs transition-colors ' +
                            (childActive
                              ? 'bg-bh-card text-white font-medium'
                              : 'text-slate-400 hover:bg-bh-card hover:text-white')
                          }
                        >
                          {child.label}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </nav>
  )
}
