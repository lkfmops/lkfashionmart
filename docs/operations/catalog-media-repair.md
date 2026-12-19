# Catalog media: integrity check and repair

## Symptom

A product image URL such as
`/api/v1/catalog/media/<media-id>/<card|detail>/<sha256>.webp` answers
**HTTP 503** with `errorCode: "CATALOG_MEDIA_STORAGE_UNAVAILABLE"`.

The API serves an image only if the object at
`published/<media-id>/<sha256>.webp` in the R2 bucket:

1. exists,
2. has exactly the byte size recorded in `catalog.product_media.derivatives`,
3. carries user metadata `content-sha256` equal to the recorded digest, and
4. hashes to that digest.

Any failure is logged as `catalog.media_storage_failure` (or
`catalog.media_manifest_invalid`) and answered with 503. Since December 2026
the storefront keeps the main card image visible and shows a placeholder in the
gallery when an image fails, but the image is still missing for shoppers until
the object is repaired.

## Evidence recorded on 19 December 2026

A read-only sweep of all 49 product pages in the public sitemap requested the
216 distinct image URLs they reference: **184 returned 200 and 32 returned 503**.
The 32 failures are both renditions (card and detail) of these 16 media ids,
all in the Full-Zip Jacket and Half-Zip Pullover product families:

| Media id                               | Seen on (own or related product)          |
| -------------------------------------- | ----------------------------------------- |
| `083c814a-d93c-4c3e-8a53-c0aa0160c01c` | full-zip-jacket-navy                      |
| `10ccf6dc-df2d-4596-923a-9b928adba7ce` | full-zip-jacket-caramel                   |
| `4d60ccfe-879a-4304-bd87-c7b5e5eeef52` | half-zip pullover family (all six colors) |
| `4e587484-d94c-45e4-8ee7-de4cc5fd24a5` | half-zip-pullover-sweatshirt-black        |
| `51810008-b484-43a2-ba11-a534b6536b76` | full-zip-jacket-coffee                    |
| `6b5088dd-496b-4586-981c-0bd53e72fb9c` | half-zip-pullover-sweatshirt-navy         |
| `8b795012-3649-4940-b228-bca7bac0a7e6` | full-zip-jacket-black                     |
| `8e3fa3ab-7bd8-431f-b364-4d3be032e50c` | half-zip-pullover-sweatshirt-navy         |
| `a262e2fc-99e6-4c18-8119-60e9ec706a95` | full-zip-jacket-caramel                   |
| `ab10a990-ba41-4d41-899b-24ec4a19b4be` | half-zip-pullover-sweatshirt-coffee       |
| `ad079e7e-2003-436d-b175-397a8261a6f2` | full-zip jacket family (all six colors)   |
| `b3bbc679-71f4-4f88-9269-a71b8b522ec9` | full-zip jacket family (all six colors)   |
| `b4fe2750-4450-4334-88c5-e5a9b568029b` | full-zip-jacket-navy                      |
| `c4e21704-6303-441e-93ca-ee8130e420a7` | half-zip pullover family (all six colors) |
| `d614e4f1-b7d4-4b6f-b6ca-3ddbea5fafec` | half-zip-pullover-sweatshirt-caramel      |
| `f86a91a3-ecfe-4f1e-91d5-4f8c64d6a8ad` | half-zip-pullover-sweatshirt-caramel      |

"Seen on" lists every page whose HTML referenced the id, including the related
products carousel; the database (step 1 below) gives the owning product.

**Cause: not yet established.** The pattern (whole product families, both
renditions, every other image fine) fits objects that were not copied, or were
copied without their `content-sha256` metadata, when product media moved
between R2 buckets during the December 2026 store merge (see the store-merge
notes under `infrastructure/production/`, "Product images"). It could also be
objects uploaded to the source bucket after the copy. Step 1 tells these apart.

## 1. Diagnose (read-only)

On the server, with the shortcuts from the README (`OPS`, `dc`):

```bash
dc exec api node --env-file=/run/secrets/runtime_env \
  dist/catalog/media/catalog-media-verify.js > /tmp/media-verify.tsv
tail -n 3 /tmp/media-verify.tsv   # Summary: ok=... missing=... digest_metadata_missing=...
```

The tool lists every ready image whose derivatives do not match storage, with
columns `status, product, published, media_id, rendition, object_key`. It only
issues `SELECT` queries and `HEAD` requests. Exit code 0 means everything is
consistent, 2 means problems were found. Add `--all` to list good objects too.

| Status                     | Meaning                                   | Repair  |
| -------------------------- | ----------------------------------------- | ------- |
| `missing`                  | No object at the key                      | 2a or 3 |
| `digest_metadata_missing`  | Object copied without `content-sha256`    | 2b      |
| `digest_metadata_mismatch` | Metadata names a different digest         | 2a or 3 |
| `size_mismatch`            | Object is truncated or a different file   | 2a or 3 |
| `invalid_manifest`         | Database row's derivative list is invalid | 3       |

## 2. Repair from the source bucket (preferred)

Use an S3-compatible CLI (`aws` with `--endpoint-url
https://<account-id>.r2.cloudflarestorage.com`) and **R2 API tokens scoped to
the one bucket each**: read-only on the source, object read/write on the
destination. Do not paste tokens into tickets or chat.

**2a. Missing or wrong object.** For each reported key:

```bash
KEY=published/<media-id>/<sha256>.webp
SHA=<sha256 from the key>
aws s3 cp "s3://<source-bucket>/$KEY" ./obj.webp --endpoint-url "$SOURCE_ENDPOINT"
echo "$SHA  obj.webp" | sha256sum --check        # must print OK; stop if not
aws s3 cp ./obj.webp "s3://<destination-bucket>/$KEY" --endpoint-url "$DEST_ENDPOINT" \
  --content-type image/webp --metadata "content-sha256=$SHA"
```

**2b. Metadata lost in the copy.** Check the bytes first (download and
`sha256sum --check` as above), then rewrite only the metadata in place:

```bash
aws s3api copy-object --endpoint-url "$DEST_ENDPOINT" \
  --bucket <destination-bucket> --key "$KEY" --copy-source "<destination-bucket>/$KEY" \
  --metadata-directive REPLACE --content-type image/webp --metadata "content-sha256=$SHA"
```

The public image response is cached as immutable for a year, but failed
responses are sent with `Cache-Control: private, no-store`, so a repaired
object is served on the next request.

## 3. Repair by re-uploading (when no good copy exists)

In **Admin → Catalog → (product) → Edit → Images**, upload the original photo
again with the same alt text, put it in the same position, then remove the
broken image. The new upload gets a new media id and is processed and stored
by the API, so its derivatives are consistent by construction.

## 4. Verify

1. Run step 1 again: the summary must show only `ok=` and the exit code must
   be 0.
2. From any machine, request each previously failing URL and expect 200:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" \
     "https://lkfashionmart.com/api/v1/catalog/media/<media-id>/card/<sha256>.webp"
   ```

3. Open one Full-Zip Jacket and one Half-Zip Pullover page and hover their cards
   in the shop grid.

Until these checks pass, do not report the images as repaired.

## Prevention

- Run the step 1 check after any bucket copy, restore or migration, and as a
  scheduled job (see [monitoring](monitoring-and-alerting.md)).
- When copying objects between buckets, use a tool and flags that preserve
  user metadata, and verify with step 1 before switching traffic.
