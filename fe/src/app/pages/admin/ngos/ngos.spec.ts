import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Ngos } from './ngos';

describe('Ngos', () => {
  let component: Ngos;
  let fixture: ComponentFixture<Ngos>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Ngos],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(Ngos);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
