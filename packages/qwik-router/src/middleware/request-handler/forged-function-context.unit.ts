import { expect, it, vi } from 'vitest';
import { inlinedQrl } from '@qwik.dev/core';
import { _deserialize } from '@qwik.dev/core/internal';
import { serverQrl } from '../../runtime/src/server-functions';

it('does not invoke a registered server function with a context restored from request data', async () => {
  const privilegedOperation = vi.fn();
  const functionHash = 'forgedContextRegression123';
  serverQrl(
    inlinedQrl(function (this: any) {
      if (this.user?.role === 'admin') {
        privilegedOperation(this);
      }
      return -1;
    }, functionHash)
  );

  const data =
    '[5,[0,"lastIndexOf",9,"1#1",0,"user",5,[0,"role",0,"admin"]],0,"_",0,"forgedContextRegression123",32,[9,"1#-1"]]';
  await expect(_deserialize(data)).rejects.toThrow('Invalid serialized QRL payload');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(privilegedOperation).not.toHaveBeenCalled();
});
