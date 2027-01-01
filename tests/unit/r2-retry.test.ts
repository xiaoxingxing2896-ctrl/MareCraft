import { beforeEach, describe, expect, it, vi } from 'vitest';

const media = vi.hoisted(() => ({ delete: vi.fn() }));

vi.mock('../../src/lib/env', () => ({
  runtimeEnv: { MEDIA: { delete: media.delete } },
  isTestMode: () => true,
}));

import { deletePhotoObjectsWithRetry } from '../../src/lib/post-api';
import { deleteTileObject } from '../../src/lib/tile-admin';
import { deleteWikiImageObject } from '../../src/lib/wiki-api';

describe('R2 deletion retry fault injection', () => {
  beforeEach(() => {
    media.delete.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('retries a failed photo object once and reports only permanently failed keys', async () => {
    media.delete.mockImplementation(async (key: string) => {
      if (key === 'posts/a.jpg') {
        if (media.delete.mock.calls.filter((call) => call[0] === key).length === 1) {
          throw new Error('injected temporary R2 failure');
        }
        return;
      }
      throw new Error('injected persistent R2 failure');
    });
    const result = await deletePhotoObjectsWithRetry(['posts/a.jpg', 'posts/b.jpg']);
    expect(result).toEqual({
      deleted: ['posts/a.jpg'],
      failed: ['posts/b.jpg'],
    });
    expect(media.delete).toHaveBeenCalledTimes(4);
  });

  it('retries Wiki image deletion and returns false after persistent failure', async () => {
    media.delete
      .mockRejectedValueOnce(new Error('injected R2 failure'))
      .mockResolvedValueOnce(undefined);
    await expect(deleteWikiImageObject('wiki/a.png')).resolves.toBe(true);

    media.delete.mockReset();
    media.delete.mockRejectedValue(new Error('injected persistent failure'));
    await expect(deleteWikiImageObject('wiki/b.png')).resolves.toBe(false);
    expect(media.delete).toHaveBeenCalledTimes(2);
  });

  it('retries tile deletion and preserves a failure result for the caller', async () => {
    media.delete
      .mockRejectedValueOnce(new Error('injected R2 failure'))
      .mockResolvedValueOnce(undefined);
    await expect(deleteTileObject('tiles/uploads/a.png')).resolves.toBe(true);

    media.delete.mockReset();
    media.delete.mockRejectedValue(new Error('injected persistent failure'));
    await expect(deleteTileObject('tiles/uploads/b.png')).resolves.toBe(false);
    expect(media.delete).toHaveBeenCalledTimes(2);
  });
});
