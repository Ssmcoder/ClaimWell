# ClaimWell

[Open ClaimWell](https://claimwell.vercel.app)

ClaimWell is a free educational health-claim checker for English, Hindi and Odia. No user account or paid model key is needed. This project is an educational preview. It has no clinical sign-off and cannot recommend a dose, diagnose symptoms or establish whether something is safe for an individual.

## Try it

1. Type a general health claim or choose an example. You can also import a public article from an allowed publisher, extract text from a screenshot, or transcribe a short English or Hindi recording. You can read text in a paused video frame in all three interface languages.
2. Remove names and personal details. The checker previews the keywords that will go to public medical indexes. Switch off automatic research for a local-only check. A single typed statement starts a search when you press **Check claim**. Multi-statement and media checks have a review step. Emergency, personal and urgent messages bypass automatic research. Safety rules can miss cases.
3. The first card gives a short assessment, a reason and source links when available. It can say true, false, limited, unproven, mixed or uncertain. A missing result cannot establish falsehood. Open **Evidence and sources** to inspect providers and publication records. Offline mode uses the last installed app and its unexpired notes.
4. Searches are bounded. PubMed is queried for relevance and publication date, plus Europe PMC, MedlinePlus, ICMR, CCRAS journal metadata via Crossref, WHO and NCCIH. English keywords and related public topics may be sent for lookups. There is no unrestricted crawling or claim that every paper has been read.
5. Eligible short English claims can be compared on the device with up to six reusable abstract extracts. The app reports possible agreement, disagreement and uncertainty. This is an experimental reading aid. Abstract excerpts may omit important qualifications. Results need human review.

## Check spoken claims

Choose **Audio** or **Video**, select the spoken language, then grant permission to record or pick an existing file. Stop to transcribe. The browser processes up to two minutes and 20 MB per clip. Review the resulting text, especially any negations, medicine names and numbers. Select **Check claim**, then confirm the statements to check. The same checks, risk rules and research settings apply to text and transcripts. The model supports English and Hindi speech. Use subtitles or typed text for Odia.

- In **Video**, paste a direct public HTTPS media link or import WebVTT or SRT captions. The browser requests the file directly from its host. It omits cookies and the referrer, rejects redirects, and requires the host to allow cross-origin reads. Use public links without private tokens. A dedicated worker has its own network policy. The application server never downloads a supplied media URL.
- For player pages such as YouTube, open the video and choose **Capture tab audio** in a supported desktop browser. Choose a browser tab and enable audio in the share picker. Play the permitted spoken excerpt and stop recording. Only audio is encoded. Pages with restricted playback or no shareable audio may require an authorized caption file or pasted text. The [YouTube captions API](https://developers.google.com/youtube/v3/docs/captions/download) requires permission to edit the video.
- Caption input is limited to 512 KB and 16,000 characters. For long transcripts use smaller sections of up to 80 statements and choose up to five per check. A user action is required before sending permitted search terms. Recording, local transcription and caption import do not start a medical search.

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

The public server exposes a single POST endpoint at `/api/research`. It accepts confirmed English keywords, a public HTTPS article from an approved publisher or an anonymous correction consisting of two predefined categories. Correction categories and a random receipt go to temporary hosting logs. No claim or free text is attached. It has no account store or persistent history. The host may retain request metadata. The local desktop review service and its database are excluded from public routes. Each function instance limits requests per client IP or IPv6 prefix. The identifier uses a random per-process salt. Up to 64 successful results may stay in RAM for three minutes, keyed by a digest of the query. Public directories refresh after six hours. Setting NCBI_API_KEY on the server is optional. Provider limits still apply across instances.

- [PubMed E-utilities](https://www.ncbi.nlm.nih.gov/books/NBK25497/) and [Europe PMC](https://europepmc.org/RestfulWebService) provide records. The [MedlinePlus.gov web service](https://medlineplus.gov/about/developers/webservices/) also supplies public guidance independently. PubMed identifiers and DOI links are taken from publication metadata. Search inspects flags, merges duplicate records and shows partial failures. It is a limited search, with no guarantee of completeness, currency, study quality or independent replication. Follow the publisher for corrections.
- Extracts come only from Europe PMC open records or [NCBI BioC PubMed Central](https://www.ncbi.nlm.nih.gov/research/bionlp/APIs/BioC-PMC/) records reporting CC BY or CC0. The latter is used when too few reusable passages are found. Authors, publication, license and links accompany the text. Extracts are shortened to a single sentence and whitespace is normalized. Public videos link out without embedding or tracking. Videos explain a topic and may discuss different studies. When no library note matches, matching phrases can also surface [MedlinePlus health videos](https://medlineplus.gov/anatomyvideos.html).
- [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) ranks passages, [DeBERTa](https://huggingface.co/Xenova/nli-deberta-v3-xsmall) compares English statements, [Whisper tiny](https://huggingface.co/Xenova/whisper-tiny) transcribes and [Tesseract.js](https://github.com/naptha/tesseract.js) reads text. Check each project's licenses and the [version manifest](public/models/manifest.json). Model weights are fetched during build and served on demand from the app host. The comparison can download around 150 MB on first use. Supported browsers retrieve weights in 4 MiB pieces and verify their checksums before caching. Clearing site data removes the model cache, saved topic IDs and the language preference. No prompts are sent to an AI vendor.
- Interface and library translations require independent medical and native-language review. Original submissions, queries, names, research titles and quotes stay in their source language. Audio transcription is limited to English and Hindi. Only a small set of claim phrasings has educational assessments. ClaimWell never generates a diagnosis or auto-publishes AI judgments.
- Clinical review workflows, independent native-language validation, broader coverage, measured medical accuracy, multi-region rate limiting and a supervised user pilot remain open. Use the correction form to flag a problem category without an account. For source-specific feedback a public GitHub issue can include a topic ID and publisher URL only. Do not include patient details.

### Recovery and privacy

When sharing to the installed app, the share target limits streamed requests to 9 MB, with an 8 MB image limit. It stores a one-use encrypted copy locally so a restarted service worker can finish the handoff. The decryption key travels in the URL fragment and is cleared after delivery. The app rejects shares older than 60 seconds and removes expired entries on subsequent worker activity if the timer could not run. Avoid sharing private records.

The optional local Chrome extension opens the editor at `http://127.0.0.1:8743/#check`. It keeps the selected text in extension session storage for a 15-second handoff to that tab, asks before inserting it, and never starts a search. Reload the unpacked extension after an upgrade to pick up its storage permission.

If the host redirects a video or blocks a browser read, choose a file, use an authorized final public link or share tab audio when available. Private media stays on the device. If local model files are missing, run `npm run build` to recreate the runtime assets. The development command now prepares these files before starting Vite.

## Deploy and maintain

The checked-in Vercel function region is Mumbai (`bom1`). Official directory lookups can use the saved index during refresh or an outage. Corrected papers are marked in the study list and excluded from automated conclusions pending review. Research search terms are filtered in both the browser and the server using `server/terms.json`.


Import this repository on Vercel with the Vite preset. Use the checked-in configuration and no secrets. Never set `VITE_DESK` in production. The API uses the Python runtime. Run `npm test` and `npm run build` before release. Test the alias after deployment, especially live search and browser inference. For a rollback, restore the previous deployment and revert the change in Git. Update reviewed evidence in `server/catalog.json` and translations in `src/notes.json` together. Source summaries expire after 90 days. A content reviewer must verify updated primary links, scope and dates. A change to the local review database should be preceded by a private backup. Its initial schema is in `server/001.sql`. No hosted database migration is needed.

The service charges readers nothing. Hosting and source limits may interrupt availability. Do not enable paid upgrades or commercial use without checking applicable plan terms and third-party licensing.

## How meaning matching works

The checked-in index uses the 2026-12-29 [MedlinePlus.gov XML topic release](https://medlineplus.gov/xml.html). It contains 1,017 English topic labels and 2,175 alternative names. NLM does not endorse this app. Medical content and topic names are distinct from synthetic retrieval examples.

1. The offline generator combines alternate descriptions of an exposure, a relationship and an outcome to create 920 English training examples for retrieval. It embeds them alongside individual words and topic titles using the pinned, quantized all-MiniLM-L6-v2 model. No model is trained on submissions. Synthetic text is never cited as evidence.
2. The browser checks the index checksum, builds a vector from known words and ranks neighboring example groups using cosine similarity. It requires matching concepts, direction and scope and a separation between leading scores. A user can request full-sentence re-encoding, reject a proposed match, or search independently. Similarity values are retrieval heuristics and never interpreted as medical confidence.
3. The vector index covers 21 question families including the original ten. Eight additional India-focused notes in src/india.json cover topics including dengue, bitter melon, ORS and snakebite. A suspected snakebite triggers emergency guidance immediately. The 11 trilingual answers in `src/briefs.json` expire after 90 days and link to the issuing health organizations. MedlinePlus topic titles broaden discovery. Topic coverage does not guarantee an answer for that topic.
4. The online search sends only confirmed English keywords to the research endpoint. An automatic rule-based reader checks available abstract text, without redistributing restricted abstracts. The optional AI comparison runs on the device. Directness checks protect against outcome and population changes, numbers and combined interventions. Remaining limitations include incomplete retrieval, differences between studies, duplicate cohorts, negation and model error. No clinical certification or performance estimate is implied.

To regenerate the semantic assets, download the named English and Spanish XML file from MedlinePlus.gov, run `python tools/medline-index.py path-to-xml`, then run `node tools/vectors.mjs` after the first build. Re-run `node --test tests/scope.mjs tests/semantic.mjs` and `python -m pytest -q`. Rebuild and review changed matches before publishing. The generated topic index and vectors are committed to keep production builds small and reproducible. English semantic matching is best supported. The interface and fixed notes have Hindi and Odia translations. Other languages may need manual English keywords.

## Additional India-focused checks

The 100 entries in [src/sourced.json](src/sourced.json) include three versions of each claim, a short reason per language, one shared research query, dated sources and a conclusion. They cover different outcomes from the original library, including new questions about familiar herbs. The matcher retains quantities, populations, negation and preparation details. Unsupported variations continue to the research reader. These notes expire after 90 days and participate in the same date monitor as the other notes.

Run `node --test tests/expanded.mjs` for coverage, scope changes, adverse exposures and transcript parsing. The 30 December 2026 browser regression used 100 live search responses replayed across the three languages in both builds. The earlier build showed 191 uncertain results and 109 unable to verify. The revised build displayed the reference label, explanation and primary source in all 300 cases. This set is included in the reference data. These measurements do not estimate accuracy on new claims. Some searches had incomplete provider coverage, including timeouts and rate limits. Independent clinical and language review is still needed.

## Evidence decisions and operations

- The Indian guidance links come from [ICMR workflows](https://www.icmr.gov.in/standard-treatment-workflows-stws) and [ICMR guidelines](https://www.icmr.gov.in/guidelines). The [Ministry of Ayush CCRAS journal](https://ccras.nic.in/research-journals/) is searched through the [Crossref journal index](https://api.crossref.org/journals/2581-9895). These are related references. A catalogue entry or a traditional use cannot establish efficacy.
- [WHO topics](https://www.who.int/health-topics) and [NCCIH herbs](https://www.nccih.nih.gov/health/herbsataglance) add public health web references. The closest matching page may be read. When primary findings are absent, a sufficiently close MiniLM topic can trigger a background lookup. Related-topic results are kept separate from direct evidence.
- When the CCRAS journal service fails, the app can show dated DOI and title links from the saved Crossref index. These have no weight in the verdict. Refresh with `python tools/jras.py` and review before publishing. The backup expires after 90 days.
- The automatic reader recognizes a limited set of English relationships in the available abstracts. It checks subject, direction, outcome, combination treatments and uncertainty. A recent review or guideline with a qualified finding can yield a limited assessment. Two matching recent review or guideline records with distinct lead-author names, or a recent review with direct agency corroboration, can yield likely support. Opposite results can weaken the answer. Authors can share underlying evidence, and results can be incomplete. See server/reading.py and src/verdict.ts for the exact gates. This is experimental and has no measured medical error rate.
- Source notes remain separate from live evidence. Direct conflicts can downgrade a prepared answer. Live searches do not renew a note or silently publish new medical advice. Source dates, search timestamps, timeouts and offline status are distinguished. No-access and no-evidence states do not mean a claim is false.
- Run npm test and npm run build before publishing. A scheduled GitHub Actions job checks the public homepage and research endpoint daily and fails on outages or when a note is within 14 days of expiry. Configure GitHub Actions notifications for the maintainers who need alerts. Check temporary runtime logs for the correction event. Neither health-check job logs claims. No external paging or case-management system is included.
- India emergency guidance uses [112](https://www.mha.gov.in/scheme/dial-112-emergency-response-support-system-erss) and the [AIIMS National Poisons Information Centre](https://aiims.edu/index.php?Itemid=2719&id=1096&lang=en&option=com_content&view=article). The rules and translations still need review by a clinician and native speakers.
