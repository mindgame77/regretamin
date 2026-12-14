// /assets/logos/* is served from the R2 bucket (binding LOGOS); see ../../_logos/serve.js.
import { serveLogo } from '../../_logos/serve.js';
export const onRequest = (ctx) => serveLogo(ctx);
