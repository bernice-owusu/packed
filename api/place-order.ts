import { placeOrderHandler } from './_lib/handlers';

export default async function handler(req: any, res: any) {
  return placeOrderHandler(req, res);
}
