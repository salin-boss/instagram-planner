# Instagram Planner

A local, private Instagram feed planner. Drag photos in, arrange them into single posts or carousels, see exactly how each new post will land in the context of your existing feed, crop to Instagram's aspect ratios, then export full-quality originals ready to post.

Runs on your Mac. Reads photos straight from Apple's Photos library. No cloud, no account, no upload to a server somewhere. Your photos never leave your computer.

## Why this exists

The Apple Photos app is great for browsing but terrible for planning a feed. Existing tools like Later and Planoly want you to upload everything to their cloud, log in, pay, etc. — and they can't see your actual existing feed without an API integration that personal Instagram accounts don't have access to.

This is the local alternative. It does what those tools do, but it runs entirely on your laptop, costs nothing, and stays out of the cloud.

## Features

- **Drag-and-drop photos** from Photos.app, Finder, or anywhere else
- **Multi-draft support** so you can plan multiple posts at once
- **Group photos into carousel posts** with one-click split / merge controls
- **Three-column profile-grid preview** that shows your planned posts on top of a screenshot of your real existing feed, so you know exactly how new posts will look in context
- **Single-post carousel preview** with slide-by-slide navigation
- **Non-destructive crop tool** with 4:5, 1:1, 1.91:1, 9:16, and free aspect ratio presets
- **Drag-to-pan crops** directly from either preview — see and adjust framing without opening a modal
- **Re-fetch originals** — drag in lousy Photos.app proxy thumbnails, then click one button and the app reaches into your iCloud Photos library to pull the actual full-resolution iPhone originals
- **Export** to `~/Downloads/` as numbered files (`Post-1/01.jpeg`, `02.jpeg`…) ready to AirDrop or drag into Instagram

## How it works (the trick)

When you drag a photo from Apple's Photos.app, macOS often gives you a tiny low-quality preview instead of the real photo (especially with iCloud's "Optimize Mac Storage" setting). The preview's filename contains a UUID like `04345830-AFA2-4473-989C-0908685C053F` — this is Apple's internal identifier for the photo.

This app strips that UUID out of the filename and uses [osxphotos](https://github.com/RhetTbull/osxphotos) to ask the Photos library for the real original by UUID. Result: you do the convenient "drag and drop" workflow but get true full-resolution files for posting.

## Requirements

- **macOS** (uses Apple Photos library and Finder integration)
- **Node.js 18+** (for the Next.js dev server)
- **Homebrew** ([install instructions](https://brew.sh))
- **osxphotos** (for the "re-fetch originals" feature — optional but recommended)

## Install

```sh
# 1. Clone the repo
git clone https://github.com/salin-boss/instagram-planner.git
cd instagram-planner

# 2. Install Node dependencies
npm install

# 3. Install osxphotos (for full-quality re-fetch)
brew install pipx
pipx install osxphotos
pipx ensurepath
# close and reopen your terminal after this so the PATH update takes effect

# 4. Start the dev server
npm run dev
```

Then open <http://localhost:3000> (or whatever port Next.js picks).

## Usage

1. **Drop photos** into the app from Photos.app or Finder — they get copied to `~/instagram-planner-drafts/<draft-name>/`
2. **Arrange them** by dragging the tiles in the center grid
3. **Split into multiple posts** by clicking the "↳ split" button on the tile where you want a new post to start. Each "post" group becomes a single Instagram post (carousel if multi-image)
4. **Set your current feed** (optional): take a screenshot of your Instagram profile grid on your iPhone, drag it onto the "📲 Set current feed" button. The app slices it into a 3-column grid and shows your planned posts above it for context
5. **Crop** any photo by clicking the ✂ button on a tile (full modal) or by dragging inside any preview tile to pan in-place
6. **⟳ Re-fetch originals** to upgrade the (probably lousy quality) proxy files from Photos.app to actual full-resolution originals. This is the magic step
7. **⬆ Export** to drop the finished files into `~/Downloads/Instagram-<draft>-<date>/`, organized into `Post-1/`, `Post-2/`, etc., named `01.jpeg`, `02.jpeg`… in carousel order

## Posting workflow

After exporting:

1. **AirDrop** the files from Finder → your iPhone (full quality preserved)
2. On the phone, open **Instagram → +** → select the photos in tap-order
3. Crop on the phone, caption, publish

Or:

1. Open **instagram.com → Create**
2. **Drag** the photos from Finder directly onto the Instagram upload window
3. Crop in the browser, caption, publish

## File locations

The app reads and writes only within your home directory:

- **Working photos:** `~/instagram-planner-drafts/<draft-name>/`
- **Sliced feed screenshots:** `~/instagram-planner-drafts/_feeds/<draft-name>/`
- **Exports:** `~/Downloads/Instagram-<draft>-<date>/`
- **App state** (draft order, splits, crops): `localStorage` in the browser

Nothing leaves your machine.

## Configuration

Optional environment variables:

| Var | Default | Purpose |
|---|---|---|
| `OSXPHOTOS_PATH` | auto-detect | Override the osxphotos binary location |

## Troubleshooting

### "osxphotos not found"

Make sure you ran `pipx ensurepath` and opened a new terminal afterward. Verify with `which osxphotos` — it should print a path. If not, reinstall with `pipx install osxphotos`.

### Re-fetch fails with "couldn't be fetched"

The photo might have been deleted from Photos.app after you dragged in the proxy. Either drag the photo in again from Photos, or remove that tile from your draft.

### Drag from Photos.app gives me low-quality files

This is exactly the problem **Re-fetch originals** solves. Drop them in, click ⟳, get real originals.

### Photos won't drop into the app

The drop zone is the entire page when there are no photos, or the center grid area. Make sure you're dropping image files (jpg/jpeg/png/heic/webp/gif).

### "Cannot find module 'sharp'" or similar

`npm install` again. The `sharp` module sometimes needs a rebuild after Node version upgrades.

## Tech stack

- **Next.js** (App Router) + TypeScript
- **Tailwind CSS** for styling
- **@dnd-kit** for drag-and-drop reordering
- **sharp** for image processing (cropping, thumbnails, HEIC conversion)
- **react-image-crop** for the modal crop editor
- **osxphotos** (Python CLI, optional) for reaching into the Apple Photos library

## License

MIT. Do whatever you want.
