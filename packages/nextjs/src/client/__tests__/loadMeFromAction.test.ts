// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDAPIError} from '@thunderid/node';
import {describe, expect, it} from 'vitest';
import loadMeFromAction from '../loadMeFromAction';

describe('loadMeFromAction', () => {
  it('returns the data of a successful action', async () => {
    await expect(loadMeFromAction(Promise.resolve({data: 3, success: true}))).resolves.toBe(3);
  });

  it('raises a refusal as an API error with its status and code', async () => {
    await expect(
      loadMeFromAction(Promise.resolve({code: 'X-1', statusCode: 403, success: false})),
    ).rejects.toMatchObject({code: 'X-1', statusCode: 403});
    await expect(loadMeFromAction(Promise.resolve({success: false}))).rejects.toThrow(ThunderIDAPIError);
    await expect(loadMeFromAction(Promise.resolve({success: false}))).rejects.toMatchObject({
      code: 'Me-ResponseError-001',
    });
  });

  it("keeps the server's own error code, so a component can show the message for it", async () => {
    const error: unknown = await loadMeFromAction(
      Promise.resolve({code: 'X-1', serverCode: 'PSK-1016', statusCode: 400, success: false}),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ThunderIDAPIError);
    expect((error as ThunderIDAPIError).serverError?.code).toBe('PSK-1016');
    expect((error as ThunderIDAPIError).message).toBe('Self-service request failed');
  });
});
