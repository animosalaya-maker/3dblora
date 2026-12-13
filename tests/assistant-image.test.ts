import test from "node:test";
import assert from "node:assert/strict";
import { hasMatchingImageSignature, MAX_ASSISTANT_IMAGE_BYTES } from "../lib/assistant-image";

test("image validation checks JPEG, PNG and WebP signatures against declared MIME", () => {
  assert.equal(hasMatchingImageSignature(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]), "image/jpeg"), true);
  assert.equal(hasMatchingImageSignature(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"), true);
  assert.equal(hasMatchingImageSignature(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), "image/webp"), true);
});

test("image validation rejects mismatched, unsupported and truncated file signatures", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  assert.equal(hasMatchingImageSignature(jpeg, "image/png"), false);
  assert.equal(hasMatchingImageSignature(jpeg, "image/gif"), false);
  assert.equal(hasMatchingImageSignature(Uint8Array.from([0x89, 0x50]), "image/png"), false);
  assert.equal(hasMatchingImageSignature(new Uint8Array(), "image/jpeg"), false);
});

test("assistant image size limit is five mebibytes", () => {
  assert.equal(MAX_ASSISTANT_IMAGE_BYTES, 5 * 1024 * 1024);
});
