import { updateStudentSelections } from "@/lib/student-admin";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return updateStudentSelections(request, (await params).code);
}
