import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, audit, isDemoUser } from "@/lib/api";
import { hasPermission } from "@/lib/roles";
import { isValidProvinceCounty } from "@/lib/iran";
import { enDigits } from "@/lib/persian";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH /api/schools/[id] — ویرایش کامل مدرسه (ادمین مجاز یا مدیر خود مدرسه برای متن‌ها/لوگو) */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const me = await requireUser(req);
    if (await isDemoUser(me)) return apiErr(403, "این قابلیت در حساب دمو غیرفعال است.", "DEMO_READONLY");
    const { id } = await ctx.params;
    const body = await readJson<Record<string, string | boolean | undefined>>(req);
    const school = await db.school.findUnique({ where: { id } });
    if (!school) return apiErr(404, "مدرسه یافت نشد.", "NOT_FOUND");

    const isSuper = me.role === "SUPER_ADMIN";
    const isAdminEditor = me.role === "ADMIN" && hasPermission(me, "edit_schools");
    const isOwnManager = me.role === "MANAGER" && me.schoolId === id;

    if (!isSuper && !isAdminEditor && !isOwnManager) {
      return apiErr(403, "ویرایش این مدرسه برای شما مجاز نیست.", "FORBIDDEN");
    }

    const data: Record<string, unknown> = {};
    const canFull = isSuper || isAdminEditor;

    if (canFull) {
      if (body.name !== undefined) data.name = String(body.name).trim();
      if (body.code !== undefined) data.code = String(body.code).trim();
      if (body.type !== undefined) data.type = String(body.type) || null;
      if (body.phone !== undefined) data.phone = enDigits(String(body.phone)).trim() || null;
      if (body.establishedYear !== undefined) {
        data.establishedYear = body.establishedYear ? Number(enDigits(String(body.establishedYear))) : null;
      }
      if (body.province !== undefined) data.province = String(body.province) || null;
      if (body.county !== undefined) {
        const county = String(body.county) || null;
        const province = (body.province !== undefined ? String(body.province) : school.province) ?? undefined;
        if (!isValidProvinceCounty(province, county ?? undefined)) {
          return apiErr(400, "این شهرستان به استان انتخابی تعلق ندارد.", "BAD_COUNTY");
        }
        data.county = county;
      }
      if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    }

    // مدیر مدرسه هم می‌تواند این‌ها را ویرایش کند
    if (body.address !== undefined) data.address = String(body.address) || null;
    if (body.city !== undefined) data.city = String(body.city) || null;
    if (body.motto !== undefined) data.motto = String(body.motto) || null;
    if (body.about !== undefined) data.about = String(body.about) || null;
    if (body.logoUrl !== undefined) data.logoUrl = String(body.logoUrl) || null;

    // راند ۱۸: ماژول‌های اختیاری مدرسه — شاد + نقش سرایدار (مدیر مدرسه/ادمین سرویس)
    if (body.shadEnabled !== undefined) data.shadEnabled = Boolean(body.shadEnabled);

    if (Object.keys(data).length === 0) return apiOk({ ok: true });

    await db.school.update({ where: { id }, data });
    await audit({
      user: me, action: "UPDATE_SCHOOL", entityType: "SCHOOL", entityId: id, schoolId: id,
      meta: { fields: Object.keys(data) },
    });
    return apiOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/schools/[id] — غیرفعال‌سازی امن مدرسه؛ حذف سخت تا طراحی آبشار متناسب با مدل‌های فعال غیرفعال است. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const me = await requireUser(req);
    if (await isDemoUser(me)) return apiErr(403, "این قابلیت در حساب دمو غیرفعال است.", "DEMO_READONLY");
    const { id } = await ctx.params;
    const mode = new URL(req.url).searchParams.get("mode") ?? "soft";
    if (mode !== "soft") {
      return apiErr(409, "حذف کامل مدرسه تا تکمیل بررسی وابستگی‌های داده‌ای در دسترس نیست؛ مدرسه را غیرفعال کنید.", "HARD_DELETE_DISABLED");
    }
    const isSuper = me.role === "SUPER_ADMIN";
    const isAdmin = me.role === "ADMIN" && (hasPermission(me, "delete_schools") || hasPermission(me, "edit_schools"));
    if (!isSuper && !isAdmin) {
      return apiErr(403, "غیرفعال‌سازی مدرسه برای شما مجاز نیست.", "FORBIDDEN");
    }
    const school = await db.school.findUnique({ where: { id }, select: { id: true } });
    if (!school) return apiErr(404, "مدرسه یافت نشد.", "NOT_FOUND");
    await db.school.update({ where: { id }, data: { isActive: false } });
    await audit({ user: me, action: "DEACTIVATE_SCHOOL", entityType: "SCHOOL", entityId: id, schoolId: id });
    return apiOk({ ok: true, mode: "soft" });
  } catch (e) {
    return handleApiError(e);
  }
}
