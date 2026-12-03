import React, { FC } from "react"

// Marcador partido: el bookmarklet vive en la barra de marcadores y lo que hace es restar.
// Toma el color del texto (currentColor), así sirve en tema claro y oscuro.
export const Logo: FC = () => {
    return (
        <svg width="50" height="50" viewBox="32 32 192 192" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M80 32H176A16 16 0 0 1 192 48V92H64V48A16 16 0 0 1 80 32Z" />
            <path d="M64 116H192V224L128 180L64 224Z" />
        </svg>
    )
}
