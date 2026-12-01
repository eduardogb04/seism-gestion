-- Proveedores creados por el asistente quedan marcados para que una persona los revise (02/12).
ALTER TABLE "proveedores" ADD COLUMN "para_revisar" BOOLEAN NOT NULL DEFAULT false;
