import { verifyPaystackHandler } from './_lib/handlers';

export default async function handler(req: any, res: any) {
  return verifyPaystackHandler(req, res);
}
