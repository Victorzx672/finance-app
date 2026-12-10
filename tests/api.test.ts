import { describe, expect, it } from "vitest";
import { idValido, segredoIgual } from "@/lib/api";

describe("idValido (id que chega como texto, ex.: ?id= da URL)", () => {
  it("aceita inteiro positivo escrito só com dígitos", () => {
    expect(idValido("1")).toBe(1);
    expect(idValido("42")).toBe(42);
    expect(idValido("2147483647")).toBe(2147483647);
  });

  it("recusa o que não cabe no INT do banco (antes virava erro 500)", () => {
    expect(idValido("2147483648")).toBeNull();
    expect(idValido("99999999999999999999")).toBeNull();
  });

  it("recusa zero, sinal, decimal, espaços, notação científica e lixo", () => {
    for (const v of ["0", "-1", "+5", "1.5", "1e3", " 1", "1 ", "abc", "", "0x10", "NaN", "Infinity"]) {
      expect(idValido(v), v).toBeNull();
    }
  });

  it("recusa zeros à esquerda: o id tem um jeito só de ser escrito", () => {
    expect(idValido("007")).toBeNull();
  });

  it("recusa o que não é texto (parâmetro ausente vem como null)", () => {
    expect(idValido(null)).toBeNull();
    expect(idValido(undefined)).toBeNull();
    expect(idValido(5)).toBeNull();
  });
});

describe("segredoIgual (cabeçalho do cron)", () => {
  it("aceita só o valor exato", () => {
    expect(segredoIgual("Bearer abc123", "Bearer abc123")).toBe(true);
    expect(segredoIgual("Bearer abc124", "Bearer abc123")).toBe(false);
    expect(segredoIgual("bearer abc123", "Bearer abc123")).toBe(false);
  });

  it("tamanhos diferentes dão false, sem lançar erro", () => {
    expect(segredoIgual("Bearer abc", "Bearer abc123")).toBe(false);
    expect(segredoIgual("Bearer abc1234", "Bearer abc123")).toBe(false);
    expect(segredoIgual("", "Bearer abc123")).toBe(false);
    expect(segredoIgual(null, "Bearer abc123")).toBe(false);
  });

  it("funciona com caracteres de mais de um byte", () => {
    expect(segredoIgual("Bearer ção", "Bearer ção")).toBe(true);
    expect(segredoIgual("Bearer cao", "Bearer ção")).toBe(false);
  });
});
