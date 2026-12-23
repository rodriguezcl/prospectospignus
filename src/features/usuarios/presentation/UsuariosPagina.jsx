import { PanelContextual } from "../../../shared/ui/PanelContextual.jsx";
import { AccionListado } from "../../../shared/ui/AccionListado.jsx";
import { Modal } from "../../../shared/ui/Modal.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { EncabezadoPagina } from "../../../shared/ui/contenido/EncabezadoPagina.jsx";
import { FormularioGestionCuenta } from "./FormularioGestionCuenta.jsx";

export function UsuariosPagina({ gestion }) {
  const [cuentas, cambiarCuentas] = useState([]);
  const [busqueda, buscar] = useState("");
  const normalizar = (valor) => valor.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const palabras = normalizar(busqueda.trim()).split(/\s+/);
  const visibles = cuentas.filter((c) => {
    const datos = normalizar([c.nombre, c.correo, c.rol].join(" "));
    return palabras.every((p) => datos.includes(p));
  });
  const [cargando, cambiarCargando] = useState(true);
  const [guardando, cambiarGuardando] = useState(false);
  const [error, cambiarError] = useState("");
  const [aviso, cambiarAviso] = useState("");
  const [seleccion, cambiarSeleccion] = useState(null);
  const [creando, cambiarCreando] = useState(false);
  const botonActualizar = useRef(null);
  const operacionEnCurso = useRef(false);
  const formulario = useRef(null);
  const vigente = useRef(false);

  const cargar = useCallback(async () => {
    cambiarCargando(true);
    cambiarError("");
    try {
      const lista = await gestion.listar();
      if (vigente.current) cambiarCuentas(lista);
    } catch (fallo) {
      if (vigente.current) cambiarError(fallo.message);
    } finally {
      if (vigente.current) cambiarCargando(false);
    }
  }, [gestion]);

  useEffect(() => {
    vigente.current = true;
    void cargar();
    return () => {
      vigente.current = false;
    };
  }, [cargar]);

  async function crear(evento) {
    evento.preventDefault();
    if (guardando) return;
    const datos = Object.fromEntries(new FormData(evento.currentTarget));
    cambiarGuardando(true);
    cambiarError("");
    cambiarAviso("");
    try {
      const usuario = await gestion.crear(datos);
      if (!vigente.current) return;
      formulario.current.reset();
      cambiarCreando(false);
      cambiarAviso(
        `Cuenta creada para ${usuario.correo}. Entregá la contraseña por un canal privado; el usuario podrá cambiarla desde su cuenta.`,
      );
      await cargar();
    } catch (fallo) {
      if (vigente.current) cambiarError(fallo.message);
    } finally {
      if (vigente.current) cambiarGuardando(false);
    }
  }

  async function gestionar(datos) {
    if (operacionEnCurso.current || guardando) return;
    operacionEnCurso.current = true;
    cambiarGuardando(true);
    cambiarError("");
    cambiarAviso("");
    try {
      await gestion.gestionar(datos);
      if (!vigente.current) return;
      cambiarSeleccion(null);
      cambiarAviso(
        datos.accion === "eliminar"
          ? "Cuenta eliminada. Se conservó su auditoría."
          : "Cuenta actualizada correctamente.",
      );
      await cargar();
    } catch (fallo) {
      if (vigente.current) cambiarError(fallo.message);
    } finally {
      operacionEnCurso.current = false;
      if (vigente.current) {
        cambiarGuardando(false);
      }
    }
  }

  return (
    <>
      <header className="cabecera-tarea">
        <EncabezadoPagina
          titulo="Usuarios"
          descripcion="Creá y administrá las cuentas del equipo y su acceso."
        />
        <div className="acciones-cabecera">
          <button className="btn btn-primary" onClick={() => {
            cambiarError("");
            cambiarCreando(true);
          }}>Crear cuenta</button>
          <button
            ref={botonActualizar}
            className="btn btn-outline-secondary"
            disabled={cargando || guardando || !!seleccion}
            onClick={cargar}
          >
            Actualizar
          </button>
        </div>
      </header>
      {error && !seleccion && !creando && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <div className="alert alert-success" role="status">
          {aviso}
        </div>
      )}
      {creando && (
        <Modal
          titulo="Crear cuenta"
          cerrar={() => cambiarCreando(false)}
          ocupado={guardando}
          error={error}
        >
          <form ref={formulario} onSubmit={crear} aria-busy={guardando}>
            <fieldset disabled={guardando || !!seleccion}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label" htmlFor="nombre-usuario">
                    Nombre completo
                  </label>
                  <input
                    id="nombre-usuario"
                    name="nombre"
                    onBlur={(e) => {
                      e.target.value = e.target.value.trim().toUpperCase();
                    }}
                    className="form-control"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="off"
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label" htmlFor="correo-usuario">
                    Correo electrónico
                  </label>
                  <input
                    id="correo-usuario"
                    name="correo"
                    type="email"
                    className="form-control"
                    required
                    maxLength={254}
                    autoComplete="off"
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label" htmlFor="clave-usuario">
                    Contraseña inicial
                  </label>
                  <input
                    id="clave-usuario"
                    name="clave"
                    type="password"
                    className="form-control"
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                    aria-describedby="ayuda-clave"
                  />
                  <small id="ayuda-clave">
                    Entre 10 y 128 caracteres. Compartila únicamente con su
                    titular.
                  </small>
                </div>
                <div className="col-md-6">
                  <label className="form-label" htmlFor="rol-usuario">
                    Rol
                  </label>
                  <select
                    id="rol-usuario"
                    name="rol"
                    className="form-select"
                    defaultValue="vendedor"
                  >
                    <option value="vendedor">Vendedor</option>
                    <option value="agente">Agente</option>
                    <option value="administrador">Administrador</option>
                  </select>
                  <small>El administrador puede crear otras cuentas.</small>
                </div>
              </div>
              <button type="submit" className="btn btn-primary mt-3">
                {guardando ? "Creando cuenta…" : "Crear cuenta"}
              </button>
            </fieldset>
          </form>
        </Modal>
      )}
      <section className="card">
        <div className="card-body">
          <h2 className="h5">Cuentas del equipo</h2>
          <div className="filtros-listado">
            <label>Buscar por nombre, correo o rol
              <input className="form-control" type="search" value={busqueda} onChange={(e) => buscar(e.target.value)} />
            </label>
          {busqueda && <button className="limpiar-seleccion" onClick={() => buscar("")}>Limpiar búsqueda</button>}
          <PanelContextual texto="Permisos" titulo="Permisos y eliminación de cuentas">
            <p className="text-muted small">
              Desactivar conserva la cuenta y su historial. Eliminar solo está
              permitido sin actividad comercial ni vínculos con otras cuentas.
              No podés retirar tu propio acceso.
            </p>
          </PanelContextual>
          </div>
          {seleccion && (
            <Modal
              titulo="Administrar cuenta"
              cerrar={() => cambiarSeleccion(null)}
              ocupado={guardando}
            >
              <FormularioGestionCuenta
                key={`${seleccion.cuenta.id}-${seleccion.accion}`}
                {...seleccion}
                ocupado={guardando}
                error={error}
                confirmar={gestionar}
                cancelar={() => {
                  cambiarSeleccion(null);
                }}
              />
            </Modal>
          )}
          {cargando ? (
            <p role="status">Cargando cuentas…</p>
          ) : cuentas.length === 0 ? (
            <p>No hay cuentas para mostrar.</p>
          ) : !visibles.length ? (
            <p role="status">No encontramos cuentas. Probá otro nombre, correo o rol.</p>
          ) : (
            <div className="table-responsive">
              <table className="table tabla-adaptable">
                <caption>Hasta 200 cuentas, ordenadas de la A a la Z.</caption>
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Correo</th>
                    <th scope="col">Rol</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((cuenta) => (
                    <tr key={cuenta.id}>
                      <td data-label="Nombre">{cuenta.nombre}</td>
                      <td data-label="Correo">{cuenta.correo}</td>
                      <td data-label="Rol">
                        {cuenta.rol === "administrador"
                          ? "Administrador"
                          : cuenta.rol === "agente"
                            ? "Agente"
                            : "Vendedor"}
                      </td>
                      <td data-label="Estado">
                        {cuenta.activo ? "Activa" : "Inactiva"}
                      </td>
                      <td data-label="Acciones">
                        {cuenta.lote_demostracion ? (
                          <small>
                            DEMO · retiro mediante limpieza del lote
                          </small>
                        ) : (
                      <div className="acciones-registro">
                        <AccionListado texto="Editar" etiqueta={`Editar: ${cuenta.nombre}`} disabled={guardando || !!seleccion}
                         onClick={()=>{cambiarError(""); cambiarAviso(""); cambiarSeleccion({cuenta, accion:"editar"});}} />
                        <PanelContextual acciones titulo={cuenta.nombre}>
                            {[
                              [
                                cuenta.activo ? "desactivar" : "reactivar",
                                cuenta.activo ? "Desactivar" : "Reactivar",
                              ],
                              ["eliminar", "Eliminar"],
                            ].map(([accion, etiqueta]) => (
                              <AccionListado
                                texto={etiqueta}
                                key={accion}
                                className={
                                  accion === "eliminar"
                                    ? "btn-outline-danger"
                                    : "btn-outline-primary"
                                }
                                disabled={guardando || !!seleccion}
                                etiqueta={`${etiqueta}: ${cuenta.nombre}`}
                                onClick={() => {
                                  cambiarError("");
                                  cambiarAviso("");
                                  cambiarSeleccion({ cuenta, accion });
                                }}
                              />
                            ))}
                        </PanelContextual>
                      </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
