import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { LayoutComercial } from "../layouts/LayoutComercial.jsx";
import { InicioPagina } from "../../features/inicio/index.js";
import { PaginaNoEncontrada } from "../../shared/ui/feedback/PaginaNoEncontrada.jsx";
import { tareasPara } from "../navegacion/menu.js";
import { RegistrosInicialesPagina } from "../../features/registros-iniciales/index.js";
import {
  OportunidadesPagina,
  PanelAgente,
  ResultadosAgente,
  ContinuarRegistro,
  AtencionProspecto,
} from "../../features/oportunidades/index.js";
import { VentasPagina } from "../../features/ventas/index.js";
import { PromocionesPagina } from "../../features/promociones/index.js";
import { AgendaPagina } from "../../features/agenda/index.js";
import { SupervisionPagina } from "../../features/supervision/index.js";
import {
  InformesPagina,
  PanelRendimiento,
} from "../../features/informes/index.js";
import { ConfiguracionPagina } from "../../features/configuracion/index.js";
import { ProductosPagina } from "../../features/productos/index.js";
import { AuditoriaPagina } from "../../features/auditoria/index.js";
import {
  LoginPagina,
  MiCuentaPagina,
  useSesion,
} from "../../features/autenticacion/index.js";
import { UsuariosPagina } from "../../features/usuarios/index.js";
import {
  usuarios,
  registros,
  resumenInicio,
  oportunidades,
  ventas,
  promociones,
  agenda,
  productos,
  condiciones,
  informes,
  supervision,
} from "../configuracion/servicios.js";
import { AccesoProtegido } from "./AccesoProtegido.jsx";
import { RecuperacionComercial } from "./RecuperacionComercial.jsx";

function CotizacionesAgente() {
  const id = new URLSearchParams(useLocation().search).get("id");
  return (
    <Navigate
      replace
      to={id ? "/recuperacion?id=" + encodeURIComponent(id) : "/recuperacion"}
    />
  );
}

function OportunidadesAnteriores() {
  const { search } = useLocation();
  return <Navigate replace to={{ pathname: "/cotizaciones", search }} />;
}

function RegistrosAnteriores() {
  const { search } = useLocation();
  return <Navigate replace to={{ pathname: "/prospectos", search }} />;
}

function ProspectosActuales({ children }) {
  const { search } = useLocation();
  const parametros = new URLSearchParams(search);
  // Los enlaces antiguos a una negociación conservan su destino, no abren otro contacto.
  if (parametros.has("id") || parametros.has("nueva"))
    return <Navigate replace to={{ pathname: "/cotizaciones", search }} />;
  return children;
}

const resultadosAgentes = (mes, persona) => (
  <ResultadosAgente gestion={oportunidades} mes={mes} persona={persona} />
);

export function RutasAplicacion() {
  const { perfil } = useSesion();
  const llamadas =
    new URLSearchParams(useLocation().search).get("llamadas") === "1";
  return (
    <Routes>
      <Route path="login" element={<LoginPagina />} />
      <Route element={<AccesoProtegido />}>
        <Route element={<LayoutComercial />}>
          <Route index element={<Navigate to="/inicio" replace />} />
          <Route
            path="agenda"
            element={
              perfil?.rol === "agente" ||
              (perfil?.rol === "administrador" && llamadas) ? (
                <PanelAgente
                  modo="agenda"
                  gestion={oportunidades}
                  perfil={perfil}
                />
              ) : (
                <AgendaPagina
                  key={perfil?.id}
                  gestion={agenda}
                  perfil={perfil}
                />
              )
            }
          />
          <Route
            path="inicio"
            element={
              perfil?.rol === "agente" ? (
                <PanelAgente
                  modo="inicio"
                  gestion={oportunidades}
                  perfil={perfil}
                />
              ) : (
                <InicioPagina
                  key={perfil?.id}
                  accesos={perfil ? tareasPara(perfil.rol) : []}
                  gestion={resumenInicio}
                  perfil={perfil}
                  renderPendientes={({ responsable, revision, mes }) =>
                    perfil.rol !== "agente" && (
                      <SupervisionPagina
                        compacto
                        perfil={perfil}
                        gestion={supervision}
                        persona={responsable}
                        mes={mes}
                        revision={revision}
                      />
                    )
                  }
                  renderRendimiento={({ mes, responsable, revision }) => (
                    <PanelRendimiento
                      key={`${perfil.id}-${mes}-${responsable}-${revision}`}
                      gestion={informes}
                      perfil={perfil}
                      mes={mes}
                      responsable={responsable}
                      compacto
                    />
                  )}
                />
              )
            }
          />
          <Route
            path="prospectos"
            element={
              <ProspectosActuales>
                <RegistrosInicialesPagina
                  key={perfil?.id}
                  gestion={registros}
                  perfil={perfil}
                  renderContinuacion={(registro, presentar) => (
                    <ContinuarRegistro
                      presentar={presentar}
                      key={`${registro.id}-${registro.version}`}
                      registro={registro}
                      gestion={oportunidades}
                      perfil={perfil}
                    />
                  )}
                />
              </ProspectosActuales>
            }
          />
          <Route
            path="cotizaciones"
            element={
              perfil?.rol === "agente" ? (
                <CotizacionesAgente />
              ) : (
                <OportunidadesPagina
                  key={`prospectos-${perfil?.id}`}
                  gestion={oportunidades}
                  perfil={perfil}
                />
              )
            }
          />
          <Route
            path="recuperacion"
            element={
              <RecuperacionComercial
                key={`recuperacion-${perfil?.id}`}
                gestion={oportunidades}
                perfil={perfil}
              />
            }
          />
          <Route path="oportunidades" element={<OportunidadesAnteriores />} />
          <Route path="registros" element={<RegistrosAnteriores />} />
          <Route
            path="ventas"
            element={
              <VentasPagina key={perfil?.id} gestion={ventas} perfil={perfil} />
            }
          />
          <Route
            path="promociones"
            element={
              <PromocionesPagina
                key={perfil?.id}
                gestion={promociones}
                perfil={perfil}
              />
            }
          />
          <Route path="gestiones" element={<OportunidadesAnteriores />} />
          <Route path="acciones" element={<OportunidadesAnteriores />} />
          <Route path="mi-cuenta" element={<MiCuentaPagina />} />
          <Route element={<AccesoProtegido soloAdministrador />}>
            <Route
              path="usuarios"
              element={<UsuariosPagina gestion={usuarios} />}
            />
            <Route
              path="supervision"
              element={
                <SupervisionPagina
                  key={perfil?.id}
                  perfil={perfil}
                  gestion={supervision}
                  renderAgentes={resultadosAgentes}
                  renderAtencion={(fila, actualizada) => (
                    <AtencionProspecto
                      atencion={fila.atencion}
                      nombreProspecto={fila.nombre}
                      perfil={perfil}
                      gestion={oportunidades}
                      actualizada={actualizada}
                    />
                  )}
                />
              }
            />
            <Route
              path="informes"
              element={
                <InformesPagina
                  key={perfil?.id}
                  gestion={informes}
                  renderAgentes={resultadosAgentes}
                  perfil={perfil}
                />
              }
            />
            <Route
              path="productos"
              element={<ProductosPagina key={perfil?.id} gestion={productos} />}
            />
            <Route
              path="configuracion"
              element={
                <ConfiguracionPagina key={perfil?.id} gestion={condiciones} />
              }
            />
            <Route path="auditoria" element={<AuditoriaPagina />} />
          </Route>
          <Route path="*" element={<PaginaNoEncontrada />} />
        </Route>
      </Route>
    </Routes>
  );
}
