import { DateCell, Facts, Status } from '@nalet/design-system';
import { scanModeText, type LibraryScans, type LibraryWatch } from './scans';
import { SCANS_WORDS as W } from './words';

/** One library's scans by themselves: when, next, and whether its folders are
 *  watched. A fact the server doesn't say is left out. */
export function LibraryScanFacts({ name, scans, watch }: { name: string; scans: LibraryScans; watch: LibraryWatch | undefined }) {
  const mode = scanModeText(scans.scanMode, scans.scanInterval);
  const items = [
    ...(mode ? [{ id: 'scans', name: W.scans, value: mode }] : []),
    ...(scans.nextScan ? [{ id: 'next', name: W.nextScan, value: <DateCell value={scans.nextScan} /> }] : []),
    ...(watch?.watching === 'ON' ? [{ id: 'watching', name: W.watching, value: W.on }] : []),
    ...(watch?.watching === 'UNAVAILABLE'
      ? [
          {
            id: 'watching',
            name: W.watching,
            value: (
              <>
                <Status state="warning" text={W.unavailable} />
                {watch.watchingNote && <span className="kat__line kat__muted kat__break">{watch.watchingNote}</span>}
              </>
            ),
          },
        ]
      : []),
  ];
  return items.length ? <Facts className="kat__facts-row" aria-label={name} items={items} /> : null;
}
