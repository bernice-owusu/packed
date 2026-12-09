import { aiReportHandler } from './_lib/handlers';

export default async function handler(req: any, res: any) {
  return aiReportHandler(req, res);
}
