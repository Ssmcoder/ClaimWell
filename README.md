# ClaimWell

[Open ClaimWell](https://claimwell.vercel.app)

ClaimWell is a free educational health-claim checker for English, Hindi and Odia. No user account or paid model key is needed. This project is an educational preview. It has no clinical sign-off and cannot recommend a dose, diagnose symptoms or establish whether something is safe for an individual.

## Try it

1. Type a general health claim or choose an example. You can also import a public article from an allowed publisher, extract text from a screenshot, or transcribe a short English or Hindi recording. You can read text in a paused video frame in all three interface languages.
2. Check the wording and numbers. Select up to five statements. Safety prompts take priority over automated interpretation. Use local emergency services for immediate danger.
3. Exact library matches show source notes with dated, educational assessments for lower-risk statements. Check the original sources. Higher-risk claims have additional safeguards. Related videos open on the medical publisher's own site.
4. To investigate a different claim, review and edit the English search terms, remove any private information and press **Search studies**. Open the publication identifiers to verify the source. Search is deliberately opt-in. A search result alone does not establish whether the claim is true.
5. Eligible short English claims can be compared on the device with up to six reusable abstract extracts. The app reports possible agreement, disagreement and uncertainty. This is an experimental reading aid. Abstract excerpts may omit important qualifications. Results need human review.

## Install and run locally

Use Node 24, npm, Python 3.12–3.14 and an isolated Python environment. From the project root run

```sh
python -m pip install -r requirements.txt pytest
npm ci --ignore-scripts
npm run build
python start.py
```

Visit [the local app](http://127.0.0.1:8743). The first build downloads pinned public model files with SHA-256 verification and copies local OCR and WASM assets. Later builds reuse verified files. A browser compatible with WebAssembly is required for the optional models. The basic checker works without them. Use `npm test` for software tests and `npm run dev` with the local server for frontend development.

The optional review desk is a separate local build. Set `VITE_DESK=1` before building locally to enable it. Run it on a trusted, private computer. Unlike the web build, that edition sends checks to the local Python backend. Local moderation credentials are ephemeral. Never publish the local state folder or expose the local server. Build again with the variable unset for the public UI. The optional Chromium extension in `extension/` targets only the loopback edition.

## Research and privacy

The web edition processes submitted claims, images and recordings in the browser. It stores language and optional public topic IDs locally. Check results expire after 30 minutes. Clearing a check ends the current session. Avoid names and private details even when redaction is enabled. Browser and operating system features, the host, and external sites have separate privacy policies. Avoid shared devices for private material.

The public server exposes a single POST endpoint at `/api/research`. It accepts only confirmed English keywords or an allowlisted public HTTPS article URL. It has no account store or persistent history. The host may retain request metadata. The local desktop review service and its database are excluded from public routes. Request limits are per running function instance. Provider limits still apply across instances.

- [PubMed E-utilities](https://www.ncbi.nlm.nih.gov/books/NBK25497/) and [Europe PMC](https://europepmc.org/RestfulWebService) provide records. PubMed identifiers and DOI links are taken from publication metadata. Search inspects flags, merges duplicate records and shows partial failures. It is a limited search, with no guarantee of completeness, currency, study quality or independent replication. Follow the publisher for corrections.
- Extracts come only from Europe PMC open records or [NCBI BioC PubMed Central](https://www.ncbi.nlm.nih.gov/research/bionlp/APIs/BioC-PMC/) records reporting CC BY or CC0. The latter is used when too few reusable passages are found. Authors, publication, license and links accompany the text. Extracts are shortened to a single sentence and whitespace is normalized. Public videos link out without embedding or tracking. Videos explain a topic and may discuss different studies. When no library note matches, matching phrases can also surface [MedlinePlus health videos](https://medlineplus.gov/anatomyvideos.html).
- [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) ranks passages, [DeBERTa](https://huggingface.co/Xenova/nli-deberta-v3-xsmall) compares English statements, [Whisper tiny](https://huggingface.co/Xenova/whisper-tiny) transcribes and [Tesseract.js](https://github.com/naptha/tesseract.js) reads text. Check each project's licenses and the [version manifest](public/models/manifest.json). Model weights are fetched during build and served on demand from the app host. The comparison can download around 150 MB on first use. Supported browsers retrieve weights in 4 MiB pieces and verify their checksums before caching. Clearing site data removes the model cache, saved topic IDs and the language preference. No prompts are sent to an AI vendor.
- Interface and library translations require independent medical and native-language review. Original submissions, queries, names, research titles and quotes stay in their source language. Audio transcription is limited to English and Hindi. Only a small set of claim phrasings has educational assessments. ClaimWell never generates a diagnosis or auto-publishes AI judgments.
- Clinical review workflows, independent native-language validation, broader coverage, measured medical accuracy, multi-region rate limiting and a supervised user pilot remain open. To flag a source, file a public GitHub issue with a topic ID and publisher URL only. Do not include patient details.

## Deploy and maintain

Import this repository on Vercel with the Vite preset. Use the checked-in configuration and no secrets. Never set `VITE_DESK` in production. The API uses the Python runtime. Run `npm test` and `npm run build` before release. Test the alias after deployment, especially live search and browser inference. For a rollback, restore the previous deployment and revert the change in Git. Update reviewed evidence in `server/catalog.json` and translations in `src/notes.json` together. Source summaries expire after 90 days. A content reviewer must verify updated primary links, scope and dates. A change to the local review database should be preceded by a private backup. Its initial schema is in `server/001.sql`. No hosted database migration is needed.

The service charges readers nothing. Hosting and source limits may interrupt availability. Do not enable paid upgrades or commercial use without checking applicable plan terms and third-party licensing.
