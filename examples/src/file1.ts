// Import functions from File 2
import {
  ClassFromFile2A,
  functionFromFile2A,
  functionFromFile2B,
} from './file2'

//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

export function functionFromFile1A() {
  console.log('functionFromFile1A called')
  functionFromFile2A()
}

//
//
//
//
//
//
//
//
//
//
//
//

export function functionFromFile1B() {
  console.log('functionFromFile1B called')
  functionFromFile2B()
}

//
//
//
//
//
//
//
//
//
//
//
//

export function functionFromFile1C() {
  console.log('functionFromFile1C called')
  functionFromFile2A()
}

//
//
//
//
//
//
//
//
//
//
//
//

export function functionFromFile1D() {
  console.log('functionFromFile1D called')
  // Additional logic or calls
}

//
//
//
//
//
//
//
//
//
//
//
//

export function functionFromFile1E() {
  console.log('functionFromFile1E called')
  // Additional logic or calls
}

//
//
//
//
//
//
//
//
//
//
//
//

export class ClassFromFile1A {
  propertyFromFile1A: string

  classFromFile2A: ClassFromFile2A

  constructor() {
    this.propertyFromFile1A = 'propertyFromFile1A'
    this.classFromFile2A = new ClassFromFile2A()
  }
}
