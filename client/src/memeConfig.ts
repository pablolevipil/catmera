import catDisgust from "./img/cat-disgust.jpeg";
import catGlare from "./img/cat-glare.jpeg";
import catShock from "./img/cat-shock.jpeg";
import catTongue from "./img/cat-tongue.jpeg";
import larry from "./img/larry.jpeg";

export type MemeReactionId = "tongue" | "shock" | "glare" | "disgust" | "neutral";

export interface IMemeReaction {
    id: MemeReactionId;
    label: string;
    description: string;
    imageUrl: string;
}

export interface IMemeConfig {
    thresholds: {
        eyeOpening: number;
        mouthPeek: number;
        mouthOpening: number;
        squinting: number;
        mouthAsymmetry: number;
    };
    reactions: IMemeReaction[];
}

export const defaultMemeConfig: IMemeConfig = {
    thresholds: {
        eyeOpening: 0.025,
        mouthPeek: 0.018,
        mouthOpening: 0.055,
        squinting: 0.018,
        mouthAsymmetry: 0.014,
    },
    reactions: [
        {
            id: "tongue",
            label: "Lengua afuera",
            description: "Toda la lengua afuera",
            imageUrl: catTongue,
        },
        {
            id: "shock",
            label: "En shock",
            description: "Ojos muy abiertos",
            imageUrl: catShock,
        },
        {
            id: "glare",
            label: "Mirada intensa",
            description: "Ojos entrecerrados",
            imageUrl: catGlare,
        },
        {
            id: "disgust",
            label: "Desagrado",
            description: "Poquita lengua afuera",
            imageUrl: catDisgust,
        },
        {
            id: "neutral",
            label: "Larry observa",
            description: "Expresion neutral",
            imageUrl: larry,
        },
    ],
};
