import { lazy, Suspense, useEffect, useState } from 'react'
import './Shell.css'

type Lab = 'home' | 'scheduling' | 'cache' | 'coherence'

const CacheSimulator = lazy(() => import('./CacheSimulator'))
const SchedulingSimulator = lazy(() => import('../../../gui/src/App'))
const CoherenceSimulator = lazy(() => import('./coherence/CoherenceSimulator.tsx'))

const hashToLab = (): Lab => {
  const value = window.location.hash.replace('#/', '')
  return value === 'scheduling' || value === 'cache' || value === 'coherence' ? value : 'home'
}

export default function App() {
  const [lab, setLab] = useState<Lab>(hashToLab)

  useEffect(() => {
    const onHashChange = () => setLab(hashToLab())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = (next: Lab) => {
    window.location.hash = next === 'home' ? '/' : `/${next}`
    setLab(next)
  }

  if (lab === 'home') {
    return <Launcher onOpen={navigate} />
  }

  return (
    <div className="lab-shell">
      <nav className="lab-nav" aria-label="Simulator navigation">
        <button className="lab-nav__brand" type="button" onClick={() => navigate('home')}>
          <span className="lab-nav__pulse" aria-hidden />
          ACA Simulation Lab
        </button>
        <div className="lab-nav__tabs">
          <button
            className={lab === 'scheduling' ? 'lab-nav__tab lab-nav__tab--active' : 'lab-nav__tab'}
            type="button"
            onClick={() => navigate('scheduling')}
          >
            Dynamic Scheduling
          </button>
          <button
            className={lab === 'cache' ? 'lab-nav__tab lab-nav__tab--active' : 'lab-nav__tab'}
            type="button"
            onClick={() => navigate('cache')}
          >
            Cache Replacement
          </button>
          <button
            className={lab === 'coherence' ? 'lab-nav__tab lab-nav__tab--active' : 'lab-nav__tab'}
            type="button"
            onClick={() => navigate('coherence')}
          >
            Cache Coherence
          </button>
        </div>
        <button className="lab-nav__home" type="button" onClick={() => navigate('home')}>
          All labs
        </button>
      </nav>

      <main className="lab-shell__content">
        <Suspense fallback={<div className="lab-loading">Preparing simulator…</div>}>
          {lab === 'scheduling' ? (
            <SchedulingSimulator />
          ) : lab === 'cache' ? (
            <CacheSimulator />
          ) : (
            <CoherenceSimulator />
          )}
        </Suspense>
      </main>
    </div>
  )
}

function Launcher({ onOpen }: { onOpen: (lab: Lab) => void }) {
  return (
    <main className="launcher">
      <div className="launcher__grid" aria-hidden />
      <section className="launcher__hero">
        <p className="launcher__eyebrow">
          <span />
          Advanced Computer Architecture
        </p>
        <h1>
          Explore the machine,
          <br />
          <em>one cycle at a time.</em>
        </h1>
        <p className="launcher__intro">
          Three interactive laboratories for studying instruction-level parallelism,
          memory hierarchy behavior, and multicore cache coherence.
        </p>
      </section>

      <section className="launcher__cards" aria-label="Available simulators">
        <button className="lab-card lab-card--scheduling" type="button" onClick={() => onOpen('scheduling')}>
          <span className="lab-card__number">01</span>
          <span className="lab-card__icon lab-card__icon--pipeline" aria-hidden>
            <i /><i /><i /><i />
          </span>
          <span className="lab-card__body">
            <span className="lab-card__tag">Instruction-level parallelism</span>
            <strong>Dynamic Scheduling</strong>
            <span>
              Compare Scoreboard and Tomasulo cycle by cycle. Configure functional
              units, edit instructions, and inspect every hazard.
            </span>
          </span>
          <span className="lab-card__meta">
            <span>Scoreboard</span>
            <span>Tomasulo</span>
            <b>Open lab →</b>
          </span>
        </button>

        <button className="lab-card lab-card--cache" type="button" onClick={() => onOpen('cache')}>
          <span className="lab-card__number">02</span>
          <span className="lab-card__icon lab-card__icon--cache" aria-hidden>
            <i /><i /><i /><i /><i /><i />
          </span>
          <span className="lab-card__body">
            <span className="lab-card__tag">Memory hierarchy</span>
            <strong>Cache Replacement</strong>
            <span>
              Visualize set-associative caches, step through address traces, and
              benchmark seven replacement policies side by side.
            </span>
          </span>
          <span className="lab-card__meta">
            <span>Live trace</span>
            <span>Benchmarks</span>
            <b>Open lab →</b>
          </span>
        </button>

        <button className="lab-card lab-card--coherence" type="button" onClick={() => onOpen('coherence')}>
          <span className="lab-card__number">03</span>
          <span className="lab-card__icon lab-card__icon--coherence" aria-hidden>
            <i /><i /><i /><i />
            <b />
          </span>
          <span className="lab-card__body">
            <span className="lab-card__tag">Multicore memory systems</span>
            <strong>Cache Coherence</strong>
            <span>
              Step through directory MESI, detect true and false sharing, and compare
              the paper’s FSDetect and FSLite extensions on the same trace.
            </span>
          </span>
          <span className="lab-card__meta">
            <span>MESI</span>
            <span>FSDetect</span>
            <span>FSLite</span>
            <b>Open lab →</b>
          </span>
        </button>
      </section>

      <footer className="launcher__footer">
        <span>AUT · Computer Engineering</span>
        <span>Interactive course project</span>
      </footer>
    </main>
  )
}
