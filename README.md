# ClaimWell

[Open ClaimWell](https://claimwell.vercel.app)

ClaimWell checks educational health claims in English, Hindi and Odia. It has no clinical sign-off. It cannot diagnose symptoms, provide personal treatment advice or recommend a dose. AI answers and translations can be wrong.

## Check a claim

1. Type a statement or press **Speak**. Remove private details before continuing. Use up to 1,000 characters per claim. Multi-statement drafts can be reviewed, edited and split before choosing up to five claims.
2. The browser checks for emergency and self-harm wording before submission. The server repeats the check before analysis. Detected emergencies show immediate help without calling Gemini. Safety rules can miss cases.
3. Exact, unexpired library matches use dated notes locally. Other checks require consent before any text reaches Gemini. Consent lasts in memory for the current session. Use **Withdraw AI consent** before another check, clear the session or reload to reset it.
4. For other claims the server asks Gemini to classify the text, restate health claims in English and propose search keywords. A non-health result ends the flow. A medical claim triggers a search followed by an assessment of the original wording, including negations, quantities and populations. Urgent advice shows a red warning. Personal questions are limited to general information and a referral to a clinician.
5. Read the explanation, confidence, general next steps and source links. Confidence is model-reported, with no clinical calibration. When no usable study is cited, the answer is marked as general knowledge. A provider failure displays **Analysis unavailable, try again**. Offline access is limited to installed assets, local safety checks and current notes.

## Articles and screenshots

- **Article link** reads public HTTPS pages or plain text. Review the extracted text, or paste a passage when a site blocks access. With consent, the app extracts up to five checkable health claims in one request. Edit, select and confirm before analysis. The article text is never included in the evidence packet. The server excludes matching source URLs using a digest of the final hostname and path. Mirrors may still exist.
- **Screenshot** accepts local PNG, JPEG or WebP files up to 8 MB and 16 megapixels. A direct public HTTPS image link can be up to 3 MB. Login pages and social-media post links will not work. The server checks the declared type and file signature. Use **Hide** or **Crop** to remove identifiers before reading.
- **Read screenshot** uses local Tesseract OCR. Correct the text before claim extraction. **Read with AI** separately asks permission to send only a resized, masked copy to Gemini. The longest side is at most 2,048 pixels and the full upload including JSON stays below 4 MB. Avoid private documents, medical scans and emergency messages. The app cannot screen unseen image text before an AI image read.
- The reader accepts public hosts on HTTPS port 443, including ordinary query strings. It rejects embedded credentials and common secret parameters. Each of at most three redirects is validated, resolved again and connected to a checked public IP using the destination hostname for TLS. The reader limits article bodies to 1 MB, text to 16,000 characters and the fetch to a nine-second budget.

## Voice typing

Select English, हिन्दी or ଓଡ଼ିଆ, press **Speak** on the Text tab and grant microphone access. The browser's speech provider may receive audio. Interim words appear as you speak where supported. Final words replace them. The microphone restarts after an unexpected end and stops after 30 seconds of silence. Press **Stop** to finish. Verify medicine names, numbers and negations, then press **Check claim** yourself.

**Private on-device mode** uses an installed local language pack or the bundled [Shruti ONNX](https://huggingface.co/udgamlabs/Shruti-ONNX) model. A missing browser API, unsupported language, provider failure or six seconds without a recognition start also switches to the local model. Wait for Listening before speaking. Microphone permission is still required. The initial download is about 68 MB. Speech is segmented on pauses or every four seconds with an adaptive noise threshold. Transcription can lag on slow devices. ClaimWell never stores, plays back or sends microphone audio to its own server. Escape, changing language or input, hiding the page or leaving the editor cancels capture. Use HTTPS or localhost.

## Install and run locally

Use Node 24, npm, Python 3.12–3.14 and an isolated Python environment. Copy .env.example to .env and fill in GEMINI_API_KEY on your own computer. The launcher and evaluation script read this file without overriding existing environment variables. Never commit it. From the project root run

```sh
python -m pip install -r requirements.txt pytest
npm ci --ignore-scripts
npm run build
python start.py
```

Visit [the local app](http://127.0.0.1:8743). The first build downloads pinned public model files with SHA-256 verification and copies local OCR and WASM assets. Later builds reuse verified files. A browser compatible with WebAssembly is required for the optional models. The basic checker works without them. Use `npm test` for software tests and `npm run dev` with the local server for frontend development.

The optional review desk is a separate local build. Set `VITE_DESK=1` before building locally to enable it. Run it on a trusted, private computer. That edition keeps its separate local moderation workflow. Local moderation credentials are ephemeral. Never publish the local state folder or expose the local server. Build again with the variable unset for the public UI. The optional Chromium extension in `extension/` targets only the loopback edition.

## Research and privacy

The public server offers three same-origin JSON POST endpoints requiring the X-ClaimWell header and explicit confirmation.

| Endpoint | Purpose | Request limit |
| --- | --- | --- |
| /api/analyze | One claim, optional source exclusion digest | 8 KiB, 1,000 characters |
| /api/media | Fetch page or image, or extract claims from edited text or a confirmed image | 4,000,000 bytes |
| /api/research | Explore public keywords, read a link or report a predefined issue category | 1,024 bytes |

After consent, claim or passage text goes to Google Gemini through the server. Relevant evidence records, including PubMed abstract text, may be sent during assessment. Private abstract fields are removed from public results. Image processing by Gemini requires separate confirmation. Google may use free-tier inputs and outputs to improve products, and human reviewers may process them. Never submit sensitive, personal or confidential information. Automated redaction is best effort and can miss identifiers or obscure words. Remove details yourself before submitting. Browser speech services, publishers, medical indexes and hosts have their own data practices and may log requests.

Review the [Gemini API terms](https://ai.google.dev/gemini-api/terms) before deployment. They restrict medical advice and clinical use, audience age, region and permitted use. Keep the project educational and check that the intended deployment meets those conditions. A consent prompt alone does not establish compliance.

The app stores language, voice mode and optional bookmarked topic IDs locally. Results close after 30 minutes. The server keeps up to 64 successful analyses per instance in memory for up to three minutes, keyed by a digest of the redacted input, safety level and excluded source. Public search results have a separate short cache. Clearing the screen cannot recall provider requests or flush a server cache. Analysis and media requests never write bodies to application logs. Anonymous corrections log only predefined categories and a random receipt.

Per-instance rate limiting permits 24 admitted requests per minute per client IP or IPv6 prefix, using salted identifiers. A multi-instance deployment needs additional shared controls for a global limit. Configure hosting and Gemini quotas before public use.

Gemini uses [generateContent](https://ai.google.dev/api/generate-content) with [structured JSON](https://ai.google.dev/gemini-api/docs/structured-output), without Google Search grounding. Invalid model output is retried once. Only the server maps valid citation numbers to retrieved titles and links. It discards unknown, duplicate and corrected references. The model can misread relevance or results. Read the originals before drawing conclusions.

- [PubMed E-utilities](https://www.ncbi.nlm.nih.gov/books/NBK25497/) and [Europe PMC](https://europepmc.org/RestfulWebService) provide records. The [MedlinePlus.gov web service](https://medlineplus.gov/about/developers/webservices/) also supplies public guidance independently. PubMed identifiers and DOI links are taken from publication metadata. Search inspects flags, merges duplicate records and shows partial failures. It is a limited search, with no guarantee of completeness, currency, study quality or independent replication. Follow the publisher for corrections.
- Excerpts displayed by the manual study explorer come only from Europe PMC open records or [NCBI BioC PubMed Central](https://www.ncbi.nlm.nih.gov/research/bionlp/APIs/BioC-PMC/) records reporting CC BY or CC0. The latter is used when too few reusable passages are found. Authors, publication, license and links accompany the text. Extracts are shortened to a single sentence and whitespace is normalized. Public videos link out without embedding or tracking. Videos explain a topic and may discuss different studies. When no library note matches, matching phrases can also surface [MedlinePlus health videos](https://medlineplus.gov/anatomyvideos.html).
- [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) ranks passages, [DeBERTa](https://huggingface.co/Xenova/nli-deberta-v3-xsmall) compares English statements, [Shruti](https://huggingface.co/udgamlabs/Shruti-ONNX) handles voice typing and [Tesseract.js](https://github.com/naptha/tesseract.js) reads text. Check each project's licenses and the [version manifest](public/models/manifest.json). Model weights are fetched during build and served on demand from the app host. The comparison can download around 150 MB on first use. Supported browsers retrieve weights in 4 MiB pieces and verify their checksums before caching. Clearing site data removes the model cache, saved topic IDs and the language preference.
- Interface and library translations require independent medical and native-language review. Original submissions, queries, names, research titles and quotes stay in their source language. Only a limited set of claim phrasings has dated library notes. ClaimWell never generates a diagnosis or auto-publishes AI judgments.
- Clinical review workflows, independent native-language validation, broader coverage, measured medical accuracy, multi-region rate limiting and a supervised user pilot remain open. Use the correction form to flag a problem category without an account. For source-specific feedback a public GitHub issue can include a topic ID and publisher URL only. Do not include patient details.

### Recovery and privacy

When sharing to the installed app, the share target limits streamed requests to 9 MB, with an 8 MB image limit. It stores a one-use encrypted copy locally so a restarted service worker can finish the handoff. The decryption key travels in the URL fragment and is cleared after delivery. The app rejects shares older than 60 seconds and removes expired entries on subsequent worker activity if the timer could not run. Avoid sharing private records.

The optional local Chrome extension opens the editor at `http://127.0.0.1:8743/#check`. It keeps the selected text in extension session storage for a 15-second handoff to that tab, asks before inserting it, and never starts a search. Reload the unpacked extension after an upgrade to pick up its storage permission.

If local model files are missing, run `npm run build` to recreate the runtime assets. The development command now prepares these files before starting Vite.

## Deploy and maintain

Import the repository into Vercel with the Vite preset and the checked-in configuration. The function region is Mumbai. Configure variables under **Project Settings → Environment Variables** for each relevant environment and redeploy. Do not set VITE_DESK in production. No client-side variable should contain a key.

| Server variable | Setting |
| --- | --- |
| GEMINI_API_KEY | Required for analysis and extraction. Use a secret from [Google AI Studio](https://aistudio.google.com/apikey). |
| GEMINI_MODEL | Optional. Defaults to gemini-3.8-flash. |
| GEMINI_FALLBACK_MODEL | Optional. Defaults to gemini-3.5-flash-lite for HTTP 429 or 5xx. |
| NCBI_API_KEY | Optional PubMed API key. |

Run npm test and npm run build. The automated suite uses fake provider responses. Run python tools/eval.py with a server key for a ten-case live evaluation. It uses the same Python analysis pipeline, bypassing browser notes, and can consume provider quota. It prints expected and observed verdicts, evidence basis and pass/fail. The Hindi check detects script only. This is a regression sample, not a clinical accuracy estimate. Check the preview deployment with non-sensitive samples before promoting it.

To roll back, restore a previous deployment and revert the change in Git. Keep server/catalog.json and src/notes.json synchronized. Dated notes expire after 90 days. Verify sources, scope and translations before refreshing dates. Back up the optional local review database before any schema change. There is no hosted database migration.

## Library search and maintenance

The checked-in index uses the 2026-12-29 [MedlinePlus.gov XML topic release](https://medlineplus.gov/xml.html). It contains 1,017 English topic labels and 2,175 alternative names. NLM does not endorse this app. Medical content and topic names are distinct from synthetic retrieval examples.

1. The offline generator combines alternate descriptions of an exposure, a relationship and an outcome to create 920 English training examples for retrieval. It embeds them alongside individual words and topic titles using the pinned, quantized all-MiniLM-L6-v2 model. No model is trained on submissions. Synthetic text is never cited as evidence.
2. Semantic matching is a separate library search aid. It cannot replace an AI result or assign a headline to a paraphrase. The check flow accepts exact catalog titles, aliases and dated propositions.
3. A 90-day age check gates current notes. The online evidence search sends sanitized English keywords to medical indexes. Partial outages and missing papers can affect the result.

To regenerate the semantic assets, download the named English and Spanish XML file from MedlinePlus.gov, run `python tools/medline-index.py path-to-xml`, then run `node tools/vectors.mjs` after the first build. Re-run `node --test tests/scope.mjs tests/semantic.mjs` and `python -m pytest -q`. Rebuild and review changed matches before publishing. The generated topic index and vectors are committed to keep production builds small and reproducible. English semantic matching is best supported. The interface and fixed notes have Hindi and Odia translations. Other languages may need manual English keywords.

## Additional India-focused checks

The 100 entries in [src/sourced.json](src/sourced.json) include three versions of each claim, a short reason per language, one shared research query, dated sources and a conclusion. They cover different outcomes from the original library, including new questions about familiar herbs. The matcher retains quantities, populations, negation and preparation details. Other variations go to the AI workflow after consent. These notes expire after 90 days and participate in the same date monitor as the other notes.

Run `node --test tests/expanded.mjs` for coverage, scope changes, and adverse exposures. A historical 30 December 2026 browser regression used 100 live search responses replayed across the three languages in both builds. The earlier build showed 191 uncertain results and 109 unable to verify. The revised build displayed the reference label, explanation and primary source in all 300 cases. This set is included in the reference data. These measurements do not estimate accuracy on new claims. Some searches had incomplete provider coverage, including timeouts and rate limits. Independent clinical and language review is still needed.

## Evidence decisions and operations

- The Indian guidance links come from [ICMR workflows](https://www.icmr.gov.in/standard-treatment-workflows-stws) and [ICMR guidelines](https://www.icmr.gov.in/guidelines). The [Ministry of Ayush CCRAS journal](https://ccras.nic.in/research-journals/) is searched through the [Crossref journal index](https://api.crossref.org/journals/2581-9895). These are related references. A catalogue entry or a traditional use cannot establish efficacy.
- [WHO topics](https://www.who.int/health-topics) and [NCCIH herbs](https://www.nccih.nih.gov/health/herbsataglance) add public health web references. The manual research explorer lists related topics separately from cited evidence.
- When the CCRAS journal service fails, the app can show dated DOI and title links from the saved Crossref index. These have no weight in the verdict. Refresh with `python tools/jras.py` and review before publishing. The backup expires after 90 days.
- Live searches do not renew notes. The older deterministic reader remains covered by regression tests and does not decide the headline.
- Run npm test and npm run build before publishing. A scheduled GitHub Actions job checks the public homepage and research endpoint daily and fails on outages or when a note is within 14 days of expiry. Configure GitHub Actions notifications for the maintainers who need alerts. Check temporary runtime logs for the correction event. Neither health-check job logs claims. No external paging or case-management system is included.
- India emergency guidance uses [112](https://www.mha.gov.in/scheme/dial-112-emergency-response-support-system-erss) and the [AIIMS National Poisons Information Centre](https://aiims.edu/index.php?Itemid=2719&id=1096&lang=en&option=com_content&view=article). The rules and translations still need review by a clinician and native speakers.
