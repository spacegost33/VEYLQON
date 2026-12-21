import {forward} from '../cloudflare/proxy.js';
export const onRequest = context => forward(context);
