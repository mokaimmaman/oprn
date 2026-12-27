# ZIP unzip + সাইট লাইভ — workflow গাইড

## যা করা হয়েছে

- `open.zip` unzip করা হয়েছে। ভিতরে একটাই folder (`opensurfers/`) ছিল,
  তাই সেটা **flatten** করে repo root-এ রাখা হয়েছে:
  `index.html`, `src/`, `assets/`, `vendor/`, `tools/` ইত্যাদি।
  (না হলে GitHub Pages root-এ `index.html` না পেয়ে 404 দিত।)
- কাজ শেষে **`open.zip` delete করে দেওয়া হয়েছে।**
- দুইটা GitHub Actions workflow যোগ করা হয়েছে:
  - `.github/workflows/unzip-zip.yml` — zip → unzip + zip delete + commit back
  - `.github/workflows/deploy-pages.yml` — সাইট GitHub Pages-এ live deploy

## 1) Unzip workflow (`unzip-zip.yml`)

কখন চলবে:

- repo-তে কোনো `**.zip` push করলে, অথবা
- **Actions tab → "Unzip ZIP and clean repo" → Run workflow** (manual)

যা করে:

1. সব `.zip` খুঁজে unzip করে; ভিতরে একটাই top folder থাকলে flatten করে।
2. শেষে `.zip` ফাইলটা `rm` করে delete করে।
3. Extracted files `chore: unzip archives and delete .zip files [skip ci]`
   commit দিয়ে একই branch-এ push করে দেয় (`[skip ci]` থাকায় loop হয় না)।
4. তারপর Pages deploy workflow-টা dispatch করে দেয় (GITHUB_TOKEN-এর push
   এমনিতেই কোনো workflow trigger করে না, তাই এটা দরকার)।

> Zip-Slip guard আছে: path-এ `/` দিয়ে শুরু বা `../` থাকলে workflow error দিয়ে থেমে যাবে।

## 2) সাইট লাইভ করা — GitHub Pages (খরচ ০, secret লাগে না)

Workflow তৈরি আছে। GitHub-এ সাইট live হতে দুইটা ধাপ বাকি:

### ধাপ 1 — Arena branch-টা `main`-এ merge করুন

> ⚠️ কেন GitHub-এ এখনো শুধু `open.zip` দেখছেন: unzip আসলে হয়ে গেছে,
> কিন্তু শুধু এই Arena workspace branch-এ (`arena/fc0d986f-oprn`)।
> GitHub-এর `main`-এ এখনো কিছু push/merge হয়নি, তাই ওখানে zip-ই আছে।
> Merge হলেই GitHub-এও zip চলে যাবে, extracted files চলে আসবে।

Arena থেকে branch-টা apply/PR করার পর GitHub-এ:

1. Repo খুলুন → উপরে হলুদ banner-এ **"Compare & pull request"** চাপুন
   (banner না এলে: **Pull requests → New pull request** →
   base: `main` ← compare: `arena/fc0d986f-oprn`)
2. **Create pull request** চাপুন
3. **Files changed** ট্যাবে দেখে নিন: `open.zip` deleted,
   `index.html` / `src/` / `assets/` / `vendor/` added
4. **Merge pull request → Confirm merge** চাপুন

### ধাপ 2 — GitHub Pages চালু করুন (একবারই)

1. **Settings → Pages** →
   **Build and deployment → Source: `GitHub Actions`** সিলেক্ট করুন
   (Branch অপশনটা নয় — workflow সেইভাবেই সাজানো)।
2. **Actions** ট্যাবে "Deploy site to GitHub Pages" workflow চলবে;
   কোনো কারণে auto-run না হলে ওখান থেকে **Run workflow** চাপুন।
3. Workflow সবুজ ✓ হলে সাইট live:
   `https://mokaimmaman.github.io/oprn/`
4. এরপর থেকে `main`-এ code push করলেই auto-deploy হবে
   (শুধু `.md` / workflow বদলালে deploy skip করে)।

ভুলে `main`-এ সরাসরি zip push করলেও চিন্তা নেই: `deploy-pages.yml`-এ safety-net
step আছে — runner-এর ভিতরে unzip করে ঠিক সাইটটাই deploy করবে, আর
`unzip-zip.yml` আসল repo থেকে zip মুছে extracted files commit করে দেবে।

> Vercel ব্যবহার করা হবে না — তাই কোনো Vercel config রাখা হয়নি।
> সাইট শুধু GitHub Pages দিয়েই live হবে।

## লোকালি চালানো (আগের মতোই)

```sh
python3 tools/serve.py          # http://localhost:8734/
# অথবা
python3 -m http.server 8734
```
