import { Link } from 'react-router-dom'
import { api, money, relative, useApi, useSession } from '@trueglaz/core'
import type { WantedRequest, BrowseTile, BuyerHome, HomeBrowse, HomeListing, HomeSale, MediaView, VaultItem } from '@trueglaz/core'
import { photoKindFor } from '../components/GearPhoto'
import { HomeSearch } from '../components/HomeSearch'
import { ModelPhoto } from '../components/ModelPhoto'
import { srcSet } from '../components/Gallery'
import { ErrorNote, GradeBadge, GradeText, Loading } from '../components/ui'
import './HomePage.css'

/**
 * The shop front (TG-80).
 *
 * TrueGlaz has two kinds of visitor, so the first screen has two doors: Buy,
 * the wider one because most visitors come to buy, and Sell, which starts at
 * sign-in and the one-time ID check. Then the Gear Vault invite, then two short shelves — what sold and for how
 * much (the thing a seller and a buyer both want to know), and what just came
 * in — and the four promises last ("Why buy here"; How it works is its own page, TG-224).
 * A signed-in person gets their own page instead: see [Me].
 *
 * Shorter on purpose: the brand and mount chips, the top models and the ask
 * board live in Shop and Wanted, one click away, rather than as nine equal
 * sections nobody reads to the end.
 */
export function HomePage() {
  const { session } = useSession()
  const home = useApi(() => api.home(), [])
  const browse = useApi(() => api.homeBrowse(), [])
  const mine = useApi(() => (session ? api.buyerHome() : Promise.resolve(null)), [session?.userId])
  const vault = useApi(() => (session ? api.vault() : Promise.resolve(null)), [session?.userId])
  // TG-327: what buyers are asking for. A failed or empty board simply leaves the section out.
  const wantedBoard = useApi(() => api.wantedBoard(), [])

  if (home.loading) return <Loading label="Loading" />
  if (home.error) return <ErrorNote error={home.error} onRetry={home.reload} />
  if (!home.data) return null

  const d = home.data
  const inStock = d.brands.reduce((n, b) => n + b.liveCount, 0)
  const first = (session?.displayName ?? '').split(' ')[0]
  const signedIn = !!session
  const b = browse.data

  const sold = d.recentlySold.length > 0 && (
    <Shelf
      compact
      kicker="Recently sold"
      title="What gear actually sells for here"
      blurb="Thinking of selling? This is what buyers paid."
    >
      {d.recentlySold.slice(0, 4).map((s) => <SoldCard key={s.id} sale={s} />)}
    </Shelf>
  )
  const justIn = d.justIn.length > 0 && (
    <Shelf
      kicker="Just in"
      title="Fresh off the inspection bench"
      to="/catalog?sort=newest"
      linkText={`See all ${inStock} →`}
      aside={
        <Link to={signedIn ? '/wanted?ask=1' : '/wanted'} className="home__ask">
          Can't find it? Ask for it →
        </Link>
      }
    >
      {d.justIn.slice(0, 4).map((l) => <GearCard key={l.id} listing={l} />)}
    </Shelf>
  )

  // Someone signed in has already chosen to be here: their own tiles lead, new
  // arrivals come before sold prices, and the visitor's pitch (the Buy / Sell
  // doors, the vault invite, how it works) is left out.
  // TG-228: search leads, for visitors and buyers alike. A signed-in buyer's
  // own tiles follow it; a visitor gets the browse tiles, then the pitch.
  if (signedIn) {
    return (
      <div className="home">
        <Hero inStock={inStock} hours={d.returnWindowHours} popular={b?.popular ?? []}
          title={`${greeting()}${first ? `, ${first}` : ''}. What are you looking for?`} />
        {mine.error
          ? <ErrorNote error={mine.error} onRetry={mine.reload} />
          : <Me b={mine.data ?? null} vault={vault.data ?? null} />}
        {b && <Browse b={b} />}
        {justIn}
        <WantedSection rows={wantedBoard.data ?? []} signedIn />
        {sold}
      </div>
    )
  }

  return (
    <div className="home">
      <Hero inStock={inStock} hours={d.returnWindowHours} popular={b?.popular ?? []} title="Find certified used camera gear." />
      {b && <Browse b={b} />}
      {justIn}
      <WantedSection rows={wantedBoard.data ?? []} signedIn={false} />
      <SellBand />
      {sold}
      <VaultInvite />
      <Promises hours={d.returnWindowHours} />
    </div>
  )
}

// ------------------------------------------------------------------- hero --

function Hero({ inStock, hours, popular, title }: { inStock: number; hours: number; popular: string[]; title: string }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <h1 id="hero-title" className="hero__title">{title}</h1>
      <p className="hero__lede">{inStock} pieces in stock, every one inspected and graded in our workshop.</p>
      <HomeSearch popular={popular} />
      <ul className="hero__trust">
        <li>Inspected by us</li>
        <li>Every defect written up</li>
        <li>{windowText(hours)} to return</li>
        <li>Seller paid only after you keep it</li>
      </ul>
    </section>
  )
}

// ----------------------------------------------------------------- browse --

const shopLink = (t: BrowseTile) => `/catalog?${new URLSearchParams(t.params)}`
const stock = (n: number) => `${n} in stock`

/** Shop by type, brand, condition and budget: every tile opens the Shop already filtered (TG-228). */
function Browse({ b }: { b: HomeBrowse }) {
  return (
    <div className="browse">
      {b.types.length > 0 && (
        <section aria-labelledby="by-type">
          <h2 id="by-type" className="home__kicker">Shop by type</h2>
          <ul className="browse__types">
            {b.types.map((t) => (
              <li key={t.key}>
                <Link to={shopLink(t)} className="btile">
                  <TypeIcon k={t.key} />
                  <strong>{t.label}</strong>
                  <span className="tg-muted">{stock(t.count)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {b.brands.length > 0 && (
        <section aria-labelledby="by-brand">
          <h2 id="by-brand" className="home__kicker">Shop by brand</h2>
          <ul className="browse__brands">
            {b.brands.map((t) => (
              <li key={t.key}>
                {/* TG-316: no aria-label — the visible "Canon 7 in stock" is the name, so voice control matches. */}
                <Link to={shopLink(t)} className="bbrand">
                  <span className="bbrand__name">{t.label}</span>
                  <small className="tg-muted">{stock(t.count)}</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {b.grades.length > 0 && (
        <section aria-labelledby="by-grade">
          <h2 id="by-grade" className="home__kicker">Shop by condition</h2>
          <ul className="browse__chips">
            {b.grades.map((t) => (
              <li key={t.key}><Link to={shopLink(t)} className="bchip">
                <GradeBadge code={t.params.grade} /><small>{t.count}<span className="tg-visually-hidden"> in stock</span></small></Link></li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="by-budget">
        <h2 id="by-budget" className="home__kicker">Shop by budget</h2>
        <ul className="browse__budget">
          {b.budgets.map((t) => (
            <li key={t.key}>
              {t.count > 0
                ? <Link to={shopLink(t)} className="bbudget"><strong>{t.label}</strong><span className="tg-muted">{t.count} {t.count === 1 ? 'piece' : 'pieces'}</span></Link>
                : <span className="bbudget is-empty"><strong>{t.label}</strong><span className="tg-muted">None right now</span></span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/**
 * A line drawing of its own for each kind of tile (TG-246), so camera and lens types read at a glance
 * instead of as one grey wall. Keyed by the tile's key; anything new falls back to a plain lens or camera.
 */
const ICONS: Record<string, React.ReactNode> = {
  camera: <><rect x="6" y="14" width="52" height="28" rx="5" /><circle cx="32" cy="28" r="9" className="acc" /><path d="M14 14l3-5h8l2 5M46 20h6" /></>,
  lens: <><circle cx="32" cy="24" r="18" /><circle cx="32" cy="24" r="11" className="acc" /><circle cx="32" cy="24" r="4" /></>,
  prime: <><path d="M16 8h26v32H16z" /><path d="M42 14h9v20h-9M22 8v32" className="acc" /></>,
  zoom: <><path d="M8 14h40v20H8z" /><path d="M48 18h8v12h-8M14 14v20M20 14v20M26 14v20M32 14v20" className="acc" /></>,
  standard: <><path d="M12 14h32v20H12z" /><path d="M44 18h8v12h-8M18 14v20M24 14v20" className="acc" /></>,
  telephoto: <><path d="M4 16h44v16H4z" /><path d="M48 19h10v10H48M12 16v16M18 16v16" className="acc" /></>,
  supertele: <><path d="M2 16h44v16H2z" /><path d="M46 19h12v10H46M12 16v16M18 16v16M22 32v8h8v-8" className="acc" /></>,
  wide: <><path d="M22 12h16l8 6v12l-8 6H22l-6-6V18z" /><circle cx="32" cy="24" r="6" className="acc" /></>,
  ultrawide: <><circle cx="32" cy="24" r="15" /><circle cx="32" cy="24" r="8" className="acc" /><path d="M12 24h-6M52 24h6" /></>,
  fisheye: <><circle cx="32" cy="24" r="15" /><path d="M18 24c4-9 24-9 28 0M18 24c4 9 24 9 28 0" className="acc" /></>,
  macro: <><path d="M12 14h30v20H12z" /><path d="M42 19h8v10h-8M18 14v20" /><circle cx="56" cy="24" r="3" className="acc" /></>,
  tiltshift: <><path d="M10 18l34-7v26l-34-7z" /><path d="M44 16h8v16h-8" className="acc" /></>,
}

function iconFor(k: string): string {
  if (k === 'cat-cameras') return 'camera'
  if (k === 'cat-lenses') return 'lens'
  if (k === 'lens-prime') return 'prime'
  if (k === 'lens-zoom' || k === 'lens-super_zoom') return 'zoom'
  if (k === 'range-standard') return 'standard'
  if (k === 'range-telephoto') return 'telephoto'
  if (k === 'range-super_telephoto') return 'supertele'
  if (k === 'range-wide') return 'wide'
  if (k === 'range-ultra_wide') return 'ultrawide'
  if (k === 'range-fisheye') return 'fisheye'
  if (k === 'range-macro') return 'macro'
  if (k === 'range-tilt_shift') return 'tiltshift'
  return k.startsWith('lens-') || k.startsWith('range-') ? 'lens' : 'camera'
}

function TypeIcon({ k }: { k: string }) {
  return (
    <span className="btile__icon" aria-hidden="true">
      <svg viewBox="0 0 64 48">{ICONS[iconFor(k)]}</svg>
    </span>
  )
}

/**
 * What buyers are looking for (TG-327): the newest four on the board, for a buyer who wants to ask and a seller
 * deciding what to send in. Left out when the board is empty, so a quiet board never shows an empty shelf.
 */
function WantedSection({ rows, signedIn }: { rows: WantedRequest[]; signedIn: boolean }) {
  if (rows.length === 0) return null
  const newest = [...rows].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 4)
  return (
    <Shelf
      kicker="Wanted"
      title="What buyers are looking for"
      blurb="Got one of these? It has a home before you send it in."
      to="/wanted"
      linkText={rows.length > newest.length ? `Open the board (${rows.length}) →` : 'Open the board →'}
      aside={<Link to={signedIn ? '/wanted?ask=1' : '/wanted'} className="home__ask">Ask for something →</Link>}
    >
      {newest.map((r) => (
        <li key={r.id} className="card">
          <Link to="/wanted" className="card__link">
            <ModelPhoto modelId={r.productModelId} kind="gear" size="thumb" alt="" badge={false} />
            <span className="card__name">{r.wanted}</span>
          </Link>
          <span className="card__brand tg-muted">{r.maxPriceMinor != null ? `up to ${money(r.maxPriceMinor)}` : 'No budget given'}</span>
          <span className="card__grade">
            {r.minGradeCode ? <><GradeBadge code={r.minGradeCode} /> <span className="tg-muted">or better</span></> : <span className="tg-muted">Any condition</span>}
          </span>
        </li>
      ))}
    </Shelf>
  )
}

function SellBand() {
  return (
    <section className="sellband" aria-labelledby="sellband-title">
      <div>
        <h2 id="sellband-title" className="sellband__title">Selling gear? Skip the haggling.</h2>
        <p className="tg-muted sellband__lede">We inspect it, price it from real sales and sell it. Paid to your bank once the buyer keeps it.</p>
      </div>
      <div className="sellband__ctas">
        <Link to="/vault" className="tg-button">Open my Gear Vault</Link>
        <Link to="/sell" className="tg-button tg-button--primary">Start selling</Link>
      </div>
    </section>
  )
}

// ------------------------------------------------------------ gear vault --

/**
 * The Vault invite. Parked (TG-253 to TG-255): it no longer promises a value for the kit; it
 * offers what the Vault does today, which is keeping gear, its warranty and its insurance in one place.
 */
function VaultInvite() {
  return (
    <section className="vault-invite" aria-labelledby="vault-invite">
      <div className="vault-invite__copy">
        <p className="home__kicker">Gear Vault · free</p>
        <h2 id="vault-invite" className="vault-invite__title">Keep all your gear in one place</h2>
        <p className="vault-invite__lede">
          Add the gear you own. Keep its warranty and serial number private to you, and get it insured.
        </p>
        <ul className="vault-invite__list">
          <li>Every item, with its warranty and when it ends</li>
          <li>Get an insurance quote for any item</li>
          <li>Sell any item with us when you are ready</li>
        </ul>
        <Link to="/vault" className="tg-button tg-button--primary home-cta">Start your Gear Vault</Link>
      </div>
    </section>
  )
}

// --------------------------------------------------------------- promises --

function Promises({ hours }: { hours: number }) {
  const items: { title: string; body: string }[] = [
    { title: 'Inspected by us', body: 'Bench-tested and graded in our workshop, not by the seller.' },
    { title: 'Every defect written down', body: 'Marks, haze, worn grips: recorded in the condition report before you buy, with photos of the unit where we have them.' },
    { title: `${windowText(hours)} to return`, body: 'After delivery. Not as described? Send it back for a full refund.' },
    { title: 'Seller paid only after', body: 'Your money is held until the return window closes or you keep it.' },
  ]
  return (
    <section id="why" className="promises" aria-labelledby="why-title">
      <h2 id="why-title" className="home__kicker promises__title">Why buy here</h2>
      <ol className="promises__list">
        {items.map((p, i) => (
          <li key={p.title} className="promise">
            <span className="promise__n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <strong className="promise__title">{p.title}</strong>
            <span className="promise__body">{p.body}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ------------------------------------------------------------- signed in --

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/**
 * A signed-in person's top of the page. No order details: those live in
 * Orders, and a count with a link is all the home page needs ("2 orders on
 * the way", only when there are some). The rest is three tiles, each a reason
 * to come back today, each with one button:
 * - what they asked for is in stock (else: ask for it);
 * - their Gear Vault (else: add gear to it);
 * - selling.
 * Empty data never shows an empty box: every tile has a fallback or is left out.
 */
function Me({ b, vault }: { b: BuyerHome | null; vault: VaultItem[] | null }) {
  const onTheWay = b?.stats.inProgress ?? 0
  const ask = b?.asks.find((a) => (a.matchCount ?? 0) > 0) ?? null
  const items = vault ?? []
  const insured = items.filter((i) => i.policy).length

  return (
    <section className="me" aria-labelledby="me-title">
      <div className="me__top">
        <h2 id="me-title" className="me__hi">For you</h2>
        {onTheWay > 0 && (
          <Link to="/orders" className="me__chip">
            <span className="me__dot" aria-hidden="true" />
            <b>{onTheWay}</b> {onTheWay === 1 ? 'order' : 'orders'} on the way · Track
          </Link>
        )}
      </div>

      <div className="me__tiles">
        {ask ? (
          <div className="tile tile--navy">
            <p className="tile__k">Matches your request</p>
            <h2 className="tile__t">
              The {ask.matches[0]?.title ?? ask.wanted} you asked for: {ask.matchCount} in stock at your price
            </h2>
            {ask.matches.slice(0, 2).map((m) => (
              <Link key={m.listingId} to={`/listings/${m.listingId}`} className="tile__match">
                <span><i><GradeText code={m.gradeCode} /></i>{m.title.split('·')[0].trim()}</span><b>{money(m.priceMinor)}</b>
              </Link>
            ))}
            <Link to="/wanted" className="tg-button tg-button--primary tile__cta">See matches</Link>
          </div>
        ) : (
          <div className="tile tile--navy">
            <p className="tile__k">Wanted</p>
            <h2 className="tile__t">Can't find the gear you want? Tell us and we'll tell you when it's in.</h2>
            <Link to="/wanted?ask=1" className="tg-button tg-button--primary tile__cta">Ask for it</Link>
          </div>
        )}

        {items.length > 0 ? (
          <div className="tile tile--cream">
            <p className="tile__k">Your Gear Vault</p>
            <div className="tile__big">{items.length} {items.length === 1 ? 'item' : 'items'}</div>
            <p className="tile__sub">{insured ? `${insured} insured` : 'none insured yet'}</p>
            <Link to="/vault" className="tg-button tile__cta">Open your vault</Link>
          </div>
        ) : (
          <div className="tile tile--cream">
            <p className="tile__k">Gear Vault · free</p>
            <h2 className="tile__t">Keep your kit in one place</h2>
            <p className="tile__sub">Add what you own, track its warranty, and get it insured.</p>
            <Link to="/vault" className="tg-button tile__cta">Add your gear</Link>
          </div>
        )}

        <div className="tile tile--cream">
          <p className="tile__k">Selling?</p>
          <h2 className="tile__t">We inspect, price and sell it for you</h2>
          <p className="tile__sub">Paid to your bank once the buyer keeps it.</p>
          <Link to="/sell" className="tg-button tile__cta">Sell it with us</Link>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- shelves --

/** A short titled shelf of four, with a way through to the rest. */
function Shelf({
  kicker, title, blurb, to, linkText, aside, compact, children,
}: {
  /** Two on a phone rather than four: context, not the main shelf. */
  compact?: boolean
  kicker: string
  title: string
  blurb?: string
  to?: string
  linkText?: string
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="home__section">
      <div className="home__head">
        <div className="home__heading">
          <p className="home__kicker">{kicker}</p>
          <h2 className="home__title">{title}</h2>
          {blurb && <p className="home__blurb tg-muted">{blurb}</p>}
        </div>
        <div className="home__links">
          {aside}
          {to && <Link to={to} className="home__all">{linkText ?? 'See all →'}</Link>}
        </div>
      </div>
      <ol className={`shelf${compact ? ' shelf--compact' : ''}`}>{children}</ol>
    </section>
  )
}

function GearCard({ listing, showSaving }: { listing: HomeListing; showSaving?: boolean }) {
  const name = listing.title.split('·')[0].trim()
  return (
    <li className="card">
      <Link to={`/listings/${listing.id}`} className="card__link">
        <Cover cover={listing.cover} categorySlug={listing.categorySlug} alt="" modelSlug={listing.modelSlug} />
        {showSaving && listing.savedPct != null && <span className="card__flag">−{listing.savedPct}%</span>}
        <span className="card__name">{name}</span>
      </Link>
      <span className="card__brand tg-muted">{listing.brandName ?? 'Unlisted model'}</span>
      <span className="card__grade">
        <GradeBadge code={listing.gradeCode} />
      </span>
      <strong className="card__price">{money(listing.priceMinor)}</strong>
      {/* Only shown where it is the point of the row. A saving on every card
          everywhere turns into wallpaper and stops being read. */}
      {showSaving && listing.savedMinor != null && (
        <span className="card__saving">{money(listing.savedMinor)} less than new</span>
      )}
    </li>
  )
}

function SoldCard({ sale }: { sale: HomeSale }) {
  const name = sale.title.split('·')[0].trim()
  return (
    <li className="card card--sold">
      <Link to={`/listings/${sale.id}`} className="card__link">
        <Cover cover={sale.cover} categorySlug={sale.categorySlug} alt="" modelSlug={sale.modelSlug} />
        <span className="card__flag card__flag--sold">Sold</span>
        <span className="card__name">{name}</span>
      </Link>
      <span className="card__grade">
        <GradeBadge code={sale.gradeCode} />
      </span>
      <strong className="card__price">{money(sale.priceMinor)}</strong>
      {sale.soldAt && <span className="card__when tg-muted">Sold {relative(sale.soldAt)}</span>}
    </li>
  )
}

/**
 * The photograph on a tile, or the drawn stand-in for one.
 *
 * A rail is the one place a missing photograph is least forgivable — a row of
 * identical grey placeholders reads as a broken page rather than as a shop that
 * has not finished its photography.
 *
 * Callers pass alt="" when the item's name is printed in the same link: the
 * picture is then decoration, and a screen reader would read the name twice.
 */
function Cover({ cover, categorySlug, alt, modelSlug }: {
  cover: MediaView | null
  categorySlug: string | null
  alt: string
  modelSlug?: string | null
}) {
  // A photograph of the actual unit first, always. The model's stock picture
  // only stands in when there is none, and says so when it does.
  if (!cover) {
    return (
      <span className="card__photo">
        <ModelPhoto slug={modelSlug} kind={photoKindFor(categorySlug)} alt={alt} />
      </span>
    )
  }
  return (
    <span className="card__photo">
      <img
        src={cover.sizes[400] ?? cover.url}
        srcSet={srcSet(cover)}
        /* A tile is never wider than about 260px, so telling the browser that
           stops it reaching for the 1200px rendition on a high-DPI phone. */
        sizes="(max-width: 720px) 70vw, 260px"
        alt={alt}
        loading="lazy"
      />
    </span>
  )
}

// ---------------------------------------------------------------- helpers --

function windowText(hours: number): string {
  if (hours % 24 === 0 && hours >= 48) return `${hours / 24} days`
  return `${hours} hours`
}
