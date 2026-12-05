import { createContextId } from '@qwik.dev/core';

export type Cart = { items: number; price: number };

export const CartCtx = createContextId<Cart>('preloader-test.conditional-chain.cart');
