# katalog-manager-ui

Standalone **catalog-management console** for the zaentrum platform — the admin UI
that talks to [`katalog-manager`](https://github.com/zaentrum/katalog-manager) over
GraphQL: two apps, catalog and catalog admin, built on `@nalet/design-system`.

It is a service in its own right so it can be released independently of the
catalog **API**. It is launched from the [zaentrum portal](https://github.com/zaentrum/zaentrum-portal)
launchpad (the `katalog` app tiles) and rides the portal's SSO session — same
public OIDC client (`zaentrum-web`), same origin — so it usually loads already
signed-in.

## Two apps, each with its views

One image, mounted twice: at `/katalog` it is **catalog** ("Every title and
its files"), at `/katalog-manage` **catalog admin** ("Scans, processing and
rules"). Each is the design system's `AppLayout`, its views down the left in
the `SideNav`, under the design system's `TopBar` with its `UserMenu`
(settings leads to the portal's settings space) and its search of the apps
the portal's launchpad (`GET /api/portal/launchpad`) lists; where the
launchpad can't be read the search says "Can’t reach the portal." under its
field. The top bar starts with "skip to content", the page's first tab stop,
which moves the focus to the app's content (the layout draws no link of its
own, `skipLink={false}`):

| App | View | Address |
|---|---|---|
| catalog | movies | `movies` |
| catalog | series | `series` |
| catalog | missing | `missing` |
| catalog | collections | `collections` |
| catalog | other | `other` (in the navigation only while it holds something) |
| catalog admin | needs attention | `attention` |
| catalog admin | scans | `scans` (`scan` leads to it) |
| catalog admin | activity | `activity` |
| catalog admin | processing | `processing` |
| catalog admin | rules | `rules` |
| catalog admin | leftovers | `leftovers` |
| catalog admin | libraries | `libraries` |
| catalog admin | storages | `storages` (only with a further volume and the layout `v2`; see Storages) |
| catalog admin | settings | `settings` |

The catalog's own address leads to **movies** with its query, and with
`type=series` to **series**. catalog admin's own address opens on **needs
attention** where a processing step has failed, a title breaks a rule or a
match is to check (or a count couldn't be read), and on **scans** where nothing
does; the count beside needs attention is read when the app opens and every
minute. The window's title names the view (or the title or person a page is
about), the app and the product: "movies · catalog · zaentrum". A list's search, filters and
sort are in the address (see The catalog), and so is a title's tab (`tab`:
`details`, `episodes`, `steps`, `files`, `tracks`, `segments`, `chapters`,
`trailers`, `cast`, `diagnostics`; a series' page has no episodes tab, its
seasons stand above the tabs). An address opened signed out is the one shown
once signed in: it goes to the identity provider as the sign-in's state, and
only an address of the same app is followed back. collections and libraries
have nothing to read yet, and say so. `src/lib/apps.ts` holds the table; `npm
test` checks it and its wiring.

## For administrators

The console is for administrators: a signed-in user whose access token does
not carry the admin role (`zaentrum-admin` in `realm_access.roles`, the
defaults of katalog-manager's `KATALOG_ADMIN_ROLE` and `KATALOG_ROLES_CLAIM`)
gets a page that says so instead of the app. katalog-manager is the authority:
it refuses such a user every operation whatever the console shows. A build for
another role sets `VITE_KATALOG_ADMIN_ROLE` and `VITE_KATALOG_ROLES_CLAIM`.

Secret settings (the enrichment providers' API keys, and any setting whose
key names a credential) are write-only: the settings view shows whether each is
set, and sets or clears it, but never shows a value.

## The catalog

**movies**, **series** and **other** are three lists of the same catalog
(katalog-manager's `titles` with its `view`): other holds what is neither a
movie nor a series nor part of one. Each lists every title its filters keep, 50
at a time (**show 50 more**, with "N of M" under the list), with the count of
all that match ("312 of 2,644" where a search or a filter narrows them).
movies and series show as a **table** or as **posters**, chosen for each view
and kept in the browser.

| View | Filters | Sorts |
|---|---|---|
| movies | search, genre, year, library, match, has original, file | added, title, year, original, package |
| series | search, genre, year, library, match, missing, file | added, title, year, seasons, episodes, missing, ready, files gone, size |
| other | search, type, genre, year, library, has original, file | added, title, year, original, package |

The newest added come first. **library** and **file** show only once the
catalog has libraries. The search, the filters and the sort are in the address
(`q`, `type`, `genre`, `year`, `library`, `match`, `gaps`, `original`, `file`,
`sort`, `dir`), replaced in place; a value that is none of them is ignored. With
posters, and where a column that sorts is folded under the title, a select
**sort** stands beside the switch. A catalog event reads the rows shown again,
on until the last row shown is in the list again and at most 200 rows beyond
them. **download CSV** saves `/api/manage/titles.csv` with the view, the
filters and the sort shown, under the name katalog-manager gives the file.
Back from a title, a list is where it was: its rows, its scroll and the title
opened. After a delete it starts at its top, where it says what was deleted.

A row has one word for the title's status (`catalogStatus`); a poster carries
it only where something is to be seen to. A movie and a title of other have
what they have on disk as katalog-manager records it (`hasOriginal`,
`originalBytes`, `packageBytes`); a series has its seasons, episodes, ready
episodes, files gone and size.

### Missing episodes

katalog-manager keeps a series' episode list, and says which episodes of it that
have aired the library does not have. The view series has the column
**missing** ("—" where that is unknown, last whichever way it sorts) and the
filter **missing**: all, yes, no, unknown (`gaps=some`, `none`, `unknown`). A
poster has one mark: the title's status where that is to be seen to, else
"missing 12".

A series' page has **missing** and **episode list** (the day it was read, or why
there is none to compare with) among its facts. Its seasons and episodes are
those of the list too: an episode that isn't there is a row with its number,
title, day and **missing** or **not aired**, and is no link; a season lacking
some reads "8 of 10". Where the list's numbers are not the library's, no episode
stands as missing and one the list lacks says **not listed**.

The view **missing** (`missing`) lists every missing episode, 50 at a time and
the newest aired first: series, episode, title and aired. It has a search over
both titles, a filter **library**, sorts by aired and by series (`q`,
`library`, `sort`, `dir`), **series unknown** with their count, which leads to
them in the view series, and **download CSV** (`/api/manage/gaps.csv`). A row
leads to its series with the season open.

Against a katalog-manager without the episode lists, the view series and a
series' page are without these parts, and the view missing says it couldn't
load.

A series' page lists its seasons, each with its episodes, ready, failed and
files gone; the episodes without a season stand after the numbered ones and the
specials last. One season is open at first: the one `?season=` names, else the
first with a failed episode or a file gone, else the newest. Each episode is a
link to its own page, which leads back to the series and to its season, and to
the episode before and after. Come back to from an episode, by the browser's
back or by the series' title there, the page is as it was left. The series'
own tabs stand under its seasons.

A view and these pages need a katalog-manager with `titles(view:)`,
`catalogStatus` and a series' numbers: against an older one a list says it
couldn't load, with the reason, and a series' page says so of its episodes.

A title's page lists title, sort title, original title, year, tagline,
description, genres, tags and minimum age, each with its value and where that
comes from (`fieldSources`): by hand, files, enrichment, file name, or "—".
**edit** changes them. **save** sends the changed fields alone
(`updateItemFields`), one emptied as `null`, and locks nothing. **use the
catalog's value**, at a field that is by hand, gives it back (`giveBack`) and
shows what the answer says. Genres and tags are typed separated by commas, so
a name with a comma cannot be typed. **unlock**, on a title locked before,
is `updateItem` with `metadataLocked: false`. Against a katalog-manager
without the sources the page has no such list, and **edit** is the dialog of
title, year, tagline and description, whose save locks the title.

## Scans

Catalog admin's **scans** view lists every scan, 50 at a time and the newest
first: when, library, started by, state (with a failed scan's error under
it), added, changed, gone, passed over and took. It is filtered by library,
started by, state and changes, sorted by when or by a count or took, and both
are in the address. The list is read again when the catalog's stream says
something changed, when the window comes back to the front, and every 10
seconds while a shown scan is running, as a scan that finds nothing new says
nothing on the stream.

**scan now** scans the one library there is; with several it is a menu of
**every library** and each library by name. A library that is being scanned is
not scanned twice: its running scan is the answer. Where the libraries can't
be had it scans everything.

For the library the filter names, or the only one, the view says when it is
scanned by itself, when next, and whether its folders are watched (or why they
can't be), where katalog-manager says it. A scan that took in only what had
changed says **the changed files** under what started it.

Against a katalog-manager without `scans`, or a catalog whose database is
older than that list, the view reads `scanJobs` instead: the newest 200, with
when, state, files, inserted and updated, and no filter or sort. Every read
asks `scans` first.

## Processing

Catalog admin's **processing** view is what the pipeline holds: every step
with how many items are pending, running, done, failed, retrying, stalled past
their timeout, skipped and not applicable; the failed steps with their last
error, attempts, retry and next try; and how katalog-manager retries a failed step
by itself. A failed step is retried from its row's menu, or all at once
(**retry all failed**, for the step the filter bar names; it asks first). An
item's **Steps** tab is its step timeline, in pipeline order, with each step's
attempts, error and retry, and **retry** in a failed step's menu. A delete
removes files from disk only when ticked (see Delete). The **Tracks** tab
carries its count from the page's first read, without reading its rows
(katalog-manager's `Item.trackCount`); where katalog-manager gives no count,
or is older than it, the tab has its name alone. A failed step of a movie names
its year, in its row and in its menu's name, so two movies of one title
are told apart (`FailedStep.year`; an older katalog-manager's list has none).

These need a katalog-manager with the step retries (its `processingOverview`,
`retryPolicy`, `retryStep` and `retryFailed`): deploy it first. Against an
older one the rest of the console works, and these say they cannot read.

The page of a movie, an episode or a series has **Re-encode**, which asks
first: it encodes the title again (a series' episodes that have a file) with
the instance's current pipeline settings, the transcoder's ladder and encoder
and then the packager's (katalog-manager's `reencodeItem`), and says what it
did. Its current package plays while it is encoded; once it is packaged again
it plays by on-demand transcoding until the new package is complete. A title
whose transcode or package is running is left alone, and the dialog stays
open saying why. It needs a katalog-manager with `reencodeItem`: deploy that
first, as against an older one the dialog says the field is unknown.

## Delete

A title's **delete** asks first and says what goes, from katalog-manager's
`removalPreview`: a series' seasons and episodes or a season's episodes, the
media files and the packages (their number where ticked, "kept" where not), the
titles whose package is the only copy (a status on the packages box, and by
name under "gone for good" once ticked), the titles that stay and lose their
file, and what stays on disk and why. "regenerable" is said only where every
package has its original and the originals stay; "next scan: re-imports" only
where the originals stay and no title has its package alone. A preview that
says the removal would be refused says so, with no count of zero. The delete
names the number of episodes shown (`expectedEpisodes`): where another number
would go, or a removal stopped on its way, the dialog reads again and the title
is typed anew. With a box ticked the preview is read again before the send:
where the episodes, files, packages or only copies differ, nothing is sent and
the title is typed anew. A busy catalog says so, with **try again**. A removal
done with errors stays in the dialog with what went and what was kept; closed,
the list says it too. A delete answered after 30 seconds still takes the admin
on the title's page to the list, and a refusal that late is still said.

Without a preview nothing leaves the disk: the boxes are off and a delete
removes the catalog's entry alone, where the preview couldn't be read and
against a katalog-manager older than `removalPreview`, which the dialog says.

## Match by hand

The page of a movie, a series or an episode of one has **match by hand** in its
head. The dialog has the file beside the match (picture, name, year, length; a
value that speaks against the match in the warning colour), one
search by title or id and year (`matchCandidates`, left empty it searches by
what the catalog keeps), and the matches to choose from: the first that the
title has not is chosen, one already in the library links to that title, and
**match** sends it with what the dialog saw (`matchCheck.seen`), read in the
same answer and never again behind the dialog. A title that changed meanwhile
is refused: **reload** reads it all anew. A match that ends as failed may be
written already, so the title is read again and shown as it is. No name of a
file or a folder stands in the dialog.

A title that is not matched has a banner on the tab details with **match by
hand** and **describe by hand**, one described by hand a banner with match by
hand. Describe by hand is the fields' form: a save marks the title first
(`describeByHand`, which compares what was seen) and then writes every field that
holds a value; where the write fails, the form stays as typed. `?open=match` and
`?open=describe` on a title's address open the two.

A matched movie or series has the choice **wrong** above the search: `match`
(the search), `file` (another movie is in the file: the search, or **remove
file**, which opens delete and sends `fileWrong` with what was seen), `part`
and `nothing` (**save** answers `answerMatch` and closes the dialog, as
**match** does). A series has `match` and `nothing`; a title without a match,
or without a file, only what applies to it. An episode's dialog has its file and
its number, and `series` leads to its series' dialog; one without its season or
episode number has `series` and `nothing`. The dialog opened again has the last
answer chosen, with its day. No line of the delete dialog opened from here names a file or a folder; a
removal that left a file is **partly deleted** all the same.

Needs attention lists the **matches to check** (`matchChecks`, the first ten,
**show 10 more**), a row a title with what speaks against its match and **match
by hand**. The part is left out where there is none, its count joins the number
beside needs attention, and a katalog-manager without the list has neither the
part nor an error.

The file's picture is the frame the analyzer took, which a title keeps only as
long as its match brought no picture of its own. Against a katalog-manager
older than `matchCheck`, a title has **identify** as before and no banner;
identify stays for every title that is neither a movie, a series nor an
episode of one.

## Rules

Catalog admin's **rules** view is the report of the titles that break a
rule the transcoder or the packager reports, as katalog-manager's check
measured them (`libraryCompliance`): a program's output, the same each time
it runs. At the top, one line says when the check ran, how many titles it
checked and how many break a rule (`checkedTitles`), with **check again**
(`refreshCompliance`); a banner says what the report leaves out. Then how
many titles break each rule, by the rule's tag, with their packages' size
now and the check's estimate of it after, over those with an estimate ("≈
after"; a rule lists its titles alone), and under them how many have none,
each title once whatever rules it breaks ("3 titles have no estimate"); and
the re-encode queue in numbers: queued, processing, needs attention and
processed again. A rule the check can't hold the titles against yet
(`evaluated`), while the worker whose rule it is hasn't reported, is left
out of the summary, where its 0 would read as none broken, and out of the
rules filter, a tick of it too; the banner says why, and the rule comes
back with its count once the worker reports. Then each worker's rules as it
reported them, in words with the raw config under details, and when, or
that it never did.

Until the check has looked at a title, the view is only that the titles
haven't been checked, with **check the titles**: no summary, rules in force
or filters, which come once it has. katalog-manager's `evaluatedAt` is of
the filter's kind and search, none for a search that matches no title, so
whether the check has looked at any title is the unfiltered read's
`checkedTitles`: a search that matches nothing reads as no matches, the
check's line kept, with the time of every title's check.

The titles follow, movies by default, filtered by kind, rules and a search
("230 of 279" while something filters), a hundred at a time, a row each with
its measures in columns: the title, the video's resolution, codec and bit
rate ("≈" where it is worked out from the size and the duration), the
transcoder's cap for its kind and height, the sizes of its original, its
package, the estimate after and the saving, marked as estimates once, in
their headers ("≈ after", "≈ saving"; "−1.5 GB" where the package may grow),
the package's audio (the original's on hover), the rules it breaks as badges
("not packaged", "packaging failed", "bit rate > cap", "size > cap", "not
HEVC", "no surround", "image subs missing", the same in the summary, the
filter and the details), what processing it again does ("re-encode",
"repackage", "package", or "blocked" for a title it can't help,
`reworkBlocked`), and its status, one word. Numbers sit to the
right in figures of one width. A row's details open under the row, from the
table's own toggle named after the row: each
finding in katalog-manager's words with its technical part (a codec's id, a tool's
output), why it is blocked, the queue's reason and technical part and the original's
audio, each a name and its value. The headers of the title, the bit rate, the original, the package
(the first order, the biggest first) and the saving sort the report on
katalog-manager (`sort`, `descending`): the pages and the CSV come in the
same order. **download CSV**, a quiet button in the titles' toolbar, saves
every title the filter matches, in that
order, from katalog-manager's `compliance.csv` beside its GraphQL endpoint,
under the name katalog-manager gives it, of the kind and when the check ran,
in UTC (`rules-movies-2026-10-26T1343Z.csv`). Where the table is wider
than the app's content it scrolls sideways, its checkboxes and titles in view and the
columns fading under the title, and on a narrow screen its columns move under
each title, those with nothing to say left out. No column changes its width for the
details. The banners, the toasts,
the empty states, the filter bar, the selection toolbar and the table are the
design system's (`Banner`, `toast`, `EmptyState`, `FilterBar`,
`SelectionToolbar`, `DataTable`), and so is every list of names and values
(`Facts`).

A title is processed again from its row (**process again**), several by
ticking them, or every title that matches: the header checkbox ticks the
rows on the screen, and the toolbar then offers to select all that match and
that the queue would take (`queueable`), with their count, but not while a
check runs. A filter change keeps the rows ticked and counts those it hides;
a selection of every match goes with its filter. A title the queue holds,
queued or processing, or that processing again can't help, can't be ticked
or processed again, and every way of selecting leaves it out; its checkbox
and its button stay in the row, off, their names saying why. One confirm
asks first, the same for one title and many, titled with the button's words
("process 12 titles again"), in words as this installation processes titles
(`processing`): each title is processed again from its original with today's
settings, so many at a time and in the queue's window, in the viewer's time,
as they are set (`inflight`, `window`); its current version plays until the
new one is ready; and the original isn't changed, or, where `originals`
deletes it once the new version is complete, the confirm says it can't be
brought back and its button is the danger one. Its facts are the packages
now and about after, over the same titles, those with an estimate (a
selection's as the report's totals are, every match's from those totals),
and how many titles have no estimate (`withoutEstimate`): "5.9 TB now, about
1.3 TB after; 3 titles have no estimate". The titles go to the re-encode
queue with `queueRework`, or every match with `queueReworkMatching`, the
filter, and the number and the set of the titles the confirm named
(`expected`, the queueable set's `fingerprint`): katalog-manager queues none
when the filter matches others by then, and the view says so, reads the list
again and offers every match as it is now. What happened is said in
katalog-manager's words: a toast of the titles queued (`queuedText`), a
plain one of those the queue held already (`alreadyText`), and a warning
banner of the titles it didn't take, or that nothing was queued at all
(`notQueuedText`), each title with its reason under details
(`skippedTitles`). A title processed again that follows the rules leaves the
list and counts as processed again.

Sizes are written as chino's downloads write them: decimal units, GB with
one decimal and no trailing zero ("1.4 GB"), MB below 1 GB, and TB from
1,000 GB.

It needs a katalog-manager with `libraryCompliance` (with `sort` and
`descending`, `checkedTitles`, `matching`, `queueable` and `summary` with
`withoutEstimate` (and the queueable set's `fingerprint`, the summary's
`evaluated`), `queue`, `processing`, the rows' measures, `outcome`,
`queueReason`, `queueDetail` and `reworkBlocked`, and the `detail` of each
finding and of each rule), its `compliance.csv`, `queueRework` and
`queueReworkMatching` (with `expected` and `fingerprint`, `skippedTitles`,
`queuedText`, `alreadyText` and `notQueuedText`) and `refreshCompliance`:
against an older one the view says that the catalog service on the server
has no rules check, and the rest of the console works.

## Titles that wait

A title's head says what it waits for where a pending or running step says so
in its `details`: **waits for** storage or permission, with the **subtitle
file** or the **record** that can't be read. On the **steps** tab the step
says it instead. A title that waits for a storage says **waits for** room,
storage or `<name>: not mounted`. The console reads three forms:
katalog-manager's `waits_for=<reason> subtitle_file=<name>` (or
`record=<name>`); its `waits_for=no-room`, `storage-away` and
`not-mounted:<name>`, with what the step said before after a `;`; and the
transcoder's `waiting=storage why=…`. Any other text shows nothing. While a
title waits it is read again every 10 seconds, and on the catalog's events.

## Storages

Catalog admin's **storages** view is in the navigation, after libraries, only
while the library's layout is `v2` (`library.layout`) and a volume beyond
`media` is mounted or the catalog knows more than one storage; elsewhere, and
against a katalog-manager without `storages`, its address leads where an
unknown one does. It lists the storages (name, state, new titles, size, free,
promised, leaves free, when full, titles), with **edit** and, for a storage
that holds no title, **remove** in a row's menu, and **add storage** while a
mounted volume is no storage yet. A storage that never said its size shows a
dash. **leaves free** takes a whole number from 1 to 50. What katalog-manager
refuses stands in the dialog that asked, its sentence under **details**. The
list is read again every 30 seconds, on the catalog's events and when the
window comes back to the front, and the volumes with it, apart from it: the
table does not wait for them. No read begins while one is out, and one without
an answer after 30 seconds has failed. While there is more than one storage, a
title's overview says which it lies on.

With more than one storage the table also says where a storage's **finished
titles** go (`stay` or a storage), how many are **to go** and how many are **not
moved**; a number above 0 sets the filters of the table **moves** and brings it
into view. **edit** chooses finished titles, and says for another storage than
before how many **titles** would go, their **size**, what is **free** there and
whether it **fits** (`passPlan`). The table **moves** (`storageMoves`) stands
under the storages once there is a move or a filter is set: title, from, to,
state, waits for, size and done, with the filters **storage** and **state** in
the address, 50 rows at a time, read again as the storages are. **end move** in
a row's menu ends the move of a title that isn't switched over (`endMove`).

A movie's, an episode's and a series' overview has **move** beside storage: it
asks for another storage and says the move's size, and a series' episodes
(`movePlan`), before **move title** (`moveTitle`). While the title moves, its
head says **moves to** with the storage and the button is closed. A
katalog-manager without moves shows none of this; the console asks it once.

## Leftovers

Catalog admin's **leftovers** view lists the folders of titles the catalog no
longer has (`leftovers`), 50 at a time: title, removed on, kind, folder, size
and state, with what katalog-manager says of a folder under **details**, and
the folders it could not read as **not read**. A removable folder has
**remove** in its row's menu. It asks first, showing every removable folder of
the title with its size, those that stay and those not read, and reads them
again before it sends: where they changed, nothing is sent. A removal that
kept a folder, removed fewer than shown or could not read one is said as
partly done. The list is not read again on the catalog's events, as each read
walks the disks. Against a katalog-manager without `leftovers` the view says
it couldn't load them.

## Track languages

The page of a movie or an episode has **Tracks**: the audio and subtitle
tracks of the title's source, each with the language its source tags it
with, the one an admin set and the one it plays as (`zxx` reads "No
dialogue", `und` "Unknown"). **Set Language** sets a track's language, from
the common languages, no dialogue, unknown or another ISO 639-2 code of three
letters, or clears it so the track plays as its source says
(katalog-manager's `setTrackLanguage`). The title's package takes it when the
title is packaged again: **Re-encode**. The tracks are those a package of the
title reported; a title packaged before katalog-manager kept them lists none
until katalog-manager's `backfillSourceTracks` has read them from its
package. It needs a katalog-manager with `tracks` and `setTrackLanguage`:
against an older one the tab says it cannot read them, and the rest of the
page works.

## Plain http

At a home address (a private or link-local address, `localhost`, a `.local`
name) the console brings the SHA-256 the sign-in needs, which a browser offers
only on https (`src/lib/plainHttp.ts`). On plain http at any other host it
starts no sign-in and shows only "can't sign in here".

## Runtime-configurable mount path

The image is built once with a `/__BASE__/` placeholder base. The container
entrypoint (`docker-entrypoint.d/40-katalog-base.sh`) rewrites it to `BASE_PATH`
at start, so one image mounts at any URL path:

| `BASE_PATH`   | serves at        |
|---------------|------------------|
| `/katalog/`   | demo path-route (default) |
| `/`           | site root (standalone)    |

The OIDC issuer + web client id are read at runtime from `GET /api/config` (with
a build-time fallback), so the same published image works against any Keycloak.

## Develop

```sh
npm install          # vendored @nalet/design-system tarball in ./vendor
npm run dev          # proxies /api → http://localhost:8080 (a running katalog-manager)
npm run build        # tsc -b && vite build
npm test             # the helpers, and views in a DOM (node --test; Node 22.18+ runs .ts as is)
```

The harness runs the console as catalog admin, or as the catalog with
`HARNESS_BASE=/katalog/`, in a browser with no cluster, no Keycloak and no
katalog-manager: a stand-in for katalog-manager's GraphQL and the report's
CSV with made-up titles, and a stub of `react-oidc-context` that signs an
administrator in. The build never reads it.

```sh
node harness/mock-server.mjs &            # the stand-in on :8793 (MOCK_PORT)
npx vite --config harness/vite.config.ts  # the console on :8794 (HARNESS_PORT)
```

http://localhost:8794/katalog-manage/ opens on needs attention, with made-up
failed processing steps; `?mock=empty` opens on scans, as nothing needs
attention, and `?mock=stepsdown` has the failed steps unreadable (502) while
the rules' report answers; `?mock=listsdown` has the scans, the settings and
the titles unreadable; `?mock=episodesdown` has a series' episodes unreadable
and `?mock=longseries` gives one series 450 episodes.
An action fails or half-works where the page's cookie `mock-fail` names its
mutation and a mode, for example `mock-fail=retryFailed=partly,identify=502`:
`502`, `400`, `403` and `404` answer that HTTP status, `notdone` answers what
the server says when it did not do it, `partly` answers some done and some not
(`retryFailed`, `reencodeItem`), and `slow502` waits three seconds before the
502, so a dialog can be left meanwhile. `deleteItem` has modes of its own:
`busy` (the catalog is busy), `changed` (an episode was added meanwhile),
`unfinished` (the removal stopped on its way) and `kept` (done, with errors).
`updateItemFields` has `enrichment`, `field`, `busy` and `failed`, its four
refusals; `?mock=old` is a katalog-manager without the fields' sources.
A title's delete reads `removalPreview`: `?mock=previewdown` answers it 502,
`?mock=old` is a katalog-manager without it. `item/m002` has its package as its
only copy, `item/s1` and its season `item/s1s1` have some of those, `item/s2`
none. The mutations are `retryStep`,
`retryFailed`, `updateItem`, `updateItemFields`, `identify`, `reencodeItem`, `deleteItem`,
`packageItem`, `validateItem`, `setTrackLanguage` and `queueRework`. The
stand-in also answers the launchpad, for the
top bar's search (502 with `?mock=down`). http://localhost:8794/katalog-manage/rules
is the rules view; `?mock=` plays its other states: `empty` (every title follows the rules), `never` (never
checked), `checking`, `first-check` (the first check of an install that never
checked, under way), `unreported` (the transcoder never reported its
rules), `unreported-packager` (the packager never did), `unreported-both`
(neither did: two lines the server does not judge, the not-judged banner), `old` (a katalog-manager without the report), `down` (it
answers 502) and `delete` (originals deleted once their new version is
complete). The stand-in keeps what is queued in memory; restart it for the
seeded state. With `HARNESS_BASE=/katalog/`, http://localhost:8794/katalog/
opens on movies, with series, other and `titles.csv`; `?mock=nolibraries` is a
catalog without libraries, `?mock=noother` one with nothing in other,
`?mock=noviews` a katalog-manager without a title's status and a series'
numbers, and `?mock=old` one without the three views or libraries. `?mock=gaps`
has series with episode lists, `gapsbig` adds one of 1,000 listed episodes, one
of 40 seasons, a title of one very long word and a series with a list alone, and
`?mock=nolists` is a katalog-manager without the lists. http://localhost:8794/katalog-manage/scans
is the scans view; a scan started there ends a while later, `?mock=empty` has
none and `?mock=old` is a katalog-manager without `scans`.
http://localhost:8794/katalog-manage/leftovers is the leftovers view:
`?mock=noleftovers`, `unread`, `onlyunread`, `manyleftovers` and `old` are its
states, and `mock-fail=removeLeftovers=stands` (or `busy`, `partly`) its
removal's. A title's page waits with `?mock=waits` (`waitsrecord`,
`waitstranscode`, `waitsodd`, and for a storage `waitsroom`, `waitsaway`,
`waitsmount`). http://localhost:8794/katalog-manage/storages is the storages
view with `?mock=storages` (`storagesfull`, `storagesaway`, `storagesnosize`,
`storagesbare`, `storagesone`, `storagesunmounted`, `storagesdown`); `storageslegacy`,
`storagesnovolume` and `old` have no such view, and
`mock-fail=removeStorage=STORAGE_HOLDS_TITLES` (or another refusal's code, for
`addStorage`, `updateStorage`, `moveTitle` and `endMove` too) refuses.
`?mock=moves` has titles that move, `movesmany` 1,200 of them, `movesdown` moves
that can't be read, and `oldmoves` is a katalog-manager without moves; a title's
page moves with them too (`item/m002` is being copied). `?mock=noplaces` is a katalog-manager that does
not say a file's storage and the path within it, nor what is in it, on a title's
page and in the leftovers. On a title's files, `?mock=manytracks` has eleven
sound tracks and thirty subtitles, and `norecord` files without a record.
Matching by hand (`harness/matches.mjs`): `item/h1` is matched to the wrong
movie, `h2` by its length, `h3` is not matched, `h4` described by hand,
`item/p1` is a series and `item/p1e4` its episode; the titles' pages are those
of the catalog (`HARNESS_BASE=/katalog/`). The matches to check on needs
attention are `h1`, `h2` and `p1` (`harness/checks.mjs`): `?mock=onecheck`,
`elevenchecks`, `manychecks` (300) and `nochecks` set how many there are.
`?mock=nomatching` is a katalog-manager without matching, `?mock=viewers` one
that counts who reported a match, the episode among them, and
`mock-fail=identify=changed` (`nokey`, `unavailable`, `busy`, `notdone`,
`written`), `matchCandidates=nokey` (`unavailable`, `none`),
`describeByHand=changed`, `answerMatch=changed` (`busy`), `matchChecks=fail`
or `deleteItem=changed` refuse or fail.

## Container

```sh
docker build -t katalog-manager-ui .
docker run -e BASE_PATH=/katalog/ -p 8080:8080 katalog-manager-ui
```

GitHub Actions publishes `ghcr.io/zaentrum/katalog-manager-ui:latest` on push to
`main`.
