"use client";

import { useState } from "react";
import { partnerLinks } from "./partner-links";
import styles from "./footer-partners.module.css";

export default function FooterPartners() {
  const [paused, setPaused] = useState(false);

  return (
    <section aria-label="Directory partners" className={styles.partners}>
      <div className={styles.controls}>
        <a href="/directory-partners"><span>Directory partners</span></a>
        <button
          type="button"
          aria-label="Pause partner links scrolling"
          aria-pressed={paused}
          onClick={() => setPaused(!paused)}
          className={styles.pause}
        >
          <span>{paused ? "Resume scrolling" : "Pause scrolling"}</span>
        </button>
      </div>
      <div className={styles.viewport}>
        <div className={styles.track} data-paused={paused}>
          {[false, true].map((duplicate) => (
            <div
              key={String(duplicate)}
              className={styles.group}
              aria-hidden={duplicate ? true : undefined}
            >
              {partnerLinks.map((partner) => (
                <a
                  key={partner.href}
                  href={partner.href}
                  target="_blank"
                  rel={partner.rel || "noopener noreferrer"}
                  title={partner.title || partner.alt || partner.text}
                  tabIndex={duplicate ? -1 : undefined}
                  className={styles.link}
                >
                  {partner.src ? (
                    // External directory badges retain their original hosted assets.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={partner.src}
                      alt={partner.alt || partner.text || "Directory partner"}
                      height={15}
                      style={{ display: "block", height: 15, width: "auto", border: 0 }}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : partner.text}
                </a>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
