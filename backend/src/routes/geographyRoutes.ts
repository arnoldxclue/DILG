import { Router } from "express";
import * as geographyController from "../controllers/geographyController";
import { authenticate, requirePermission } from "../middleware/auth";

export const geographyRouter = Router();

geographyRouter.use(authenticate);

geographyRouter.get("/tree", geographyController.getHierarchyTree);
geographyRouter.get("/regions", geographyController.listRegions);
geographyRouter.post("/regions", requirePermission("geography.manage"), geographyController.createRegion);
geographyRouter.put("/regions/:id", requirePermission("geography.manage"), geographyController.updateRegion);

geographyRouter.get("/provinces", geographyController.listProvinces);
geographyRouter.post("/provinces", requirePermission("geography.manage"), geographyController.createProvince);

geographyRouter.get("/cities-municipalities", geographyController.listCitiesMunicipalities);
geographyRouter.post(
  "/cities-municipalities",
  requirePermission("geography.manage"),
  geographyController.createCityMunicipality
);

geographyRouter.get("/barangays", geographyController.listBarangays);
geographyRouter.post("/barangays", requirePermission("geography.manage"), geographyController.createBarangay);
